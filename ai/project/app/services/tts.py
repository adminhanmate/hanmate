import io
import logging
import os
import re
import threading
import wave
from pathlib import Path
from typing import Any

import numpy

logger = logging.getLogger(__name__)


PROJECT_ROOT = Path(__file__).resolve().parents[2]
MODEL_ROOT = Path(
    os.getenv("AI_TTS_MODEL_DIR", str(PROJECT_ROOT / "models" / "tts"))
).resolve()
MODEL_KEY_PATTERN = re.compile(r"^[0-9a-f]{32}$")
_MODEL_CACHE: dict[str, Any] = {}
_VOICE_CACHE: dict[str, frozenset[str]] = {}
_MODEL_CACHE_LOCK = threading.RLock()
_PYTORCH_PIPELINE: Any = None
_PYTORCH_LOCK = threading.Lock()
_CUDA_DLL_DIRECTORY_HANDLES: list[Any] = []
_CUDA_DLL_DIRECTORY_PATHS: set[str] = set()


class TTSModelError(RuntimeError):
    pass


def _configure_cuda_dll_search() -> None:
    if os.name != "nt":
        return

    from importlib.metadata import PackageNotFoundError, distribution

    cuda_packages = (
        ("nvidia-cuda-runtime-cu12", "nvidia/cuda_runtime/bin"),
        ("nvidia-cuda-nvrtc-cu12", "nvidia/cuda_nvrtc/bin"),
        ("nvidia-cublas-cu12", "nvidia/cublas/bin"),
        ("nvidia-cufft-cu12", "nvidia/cufft/bin"),
        ("nvidia-cudnn-cu12", "nvidia/cudnn/bin"),
    )
    for package_name, dll_directory in cuda_packages:
        try:
            package = distribution(package_name)
        except PackageNotFoundError:
            continue

        path = Path(package.locate_file(dll_directory))
        if path.is_dir():
            normalized_path = os.path.normcase(str(path))
            if normalized_path in _CUDA_DLL_DIRECTORY_PATHS:
                continue
            _CUDA_DLL_DIRECTORY_HANDLES.append(
                os.add_dll_directory(str(path))
            )
            _CUDA_DLL_DIRECTORY_PATHS.add(normalized_path)
            os.environ["PATH"] = (
                str(path) + os.pathsep + os.environ.get("PATH", "")
            )


def model_files(storage_key: str) -> tuple[Path, Path]:
    if not MODEL_KEY_PATTERN.fullmatch(storage_key):
        raise TTSModelError("Invalid local TTS model reference")
    model_directory = (MODEL_ROOT / storage_key).resolve()
    if model_directory.parent != MODEL_ROOT:
        raise TTSModelError("TTS model path is outside the configured model directory")
    return model_directory / "model.onnx", model_directory / "voices.bin"


def create_model_directory(storage_key: str) -> Path:
    model_file, _ = model_files(storage_key)
    model_file.parent.mkdir(parents=True, exist_ok=False)
    return model_file.parent


def remove_model_directory(storage_key: str) -> None:
    model_file, _ = model_files(storage_key)
    with _MODEL_CACHE_LOCK:
        _MODEL_CACHE.pop(storage_key, None)
        _VOICE_CACHE.pop(storage_key, None)
    if model_file.parent.exists():
        for path in model_file.parent.iterdir():
            if path.is_file():
                path.unlink()
        model_file.parent.rmdir()


def _load_kokoro(model_path: Path, voices_path: Path) -> Any:
    _configure_cuda_dll_search()

    try:
        from kokoro_onnx import Kokoro
    except ImportError as exc:
        raise TTSModelError(
            "Kokoro ONNX dependencies are not installed"
        ) from exc

    try:
        import onnxruntime as ort
    except ImportError as exc:
        raise TTSModelError(
            "Kokoro ONNX GPU dependencies are not installed"
        ) from exc

    if "CUDAExecutionProvider" not in ort.get_available_providers():
        raise TTSModelError(
            "CUDAExecutionProvider is unavailable. Install the GPU-enabled "
            "Kokoro ONNX dependencies; CPU fallback is disabled."
        )

    try:
        from onnxruntime.capi.onnxruntime_pybind11_state import (
            Fail as OnnxFail,
            InvalidArgument as OnnxInvalidArgument,
            InvalidProtobuf as OnnxInvalidProtobuf,
            NoSuchFile as OnnxNoSuchFile,
            RuntimeException as OnnxRuntimeException,
        )
    except ImportError as exc:
        raise TTSModelError(
            "Kokoro ONNX dependencies are not installed"
        ) from exc

    try:
        session = ort.InferenceSession(
            str(model_path),
            providers=["CUDAExecutionProvider"],
        )
    except (
        OSError,
        RuntimeError,
        ValueError,
        OnnxFail,
        OnnxInvalidArgument,
        OnnxInvalidProtobuf,
        OnnxNoSuchFile,
        OnnxRuntimeException,
    ) as exc:
        raise TTSModelError(
            "The Kokoro model or CUDA runtime could not be loaded. Check the "
            "ONNX model, voice file, CUDA 12, and cuDNN 9 dependencies."
        ) from exc

    if "CUDAExecutionProvider" not in session.get_providers():
        raise TTSModelError(
            "Kokoro ONNX did not activate CUDA; CPU fallback is disabled."
        )

    try:
        return Kokoro.from_session(session, str(voices_path))
    except (
        OSError,
        RuntimeError,
        ValueError,
        OnnxFail,
        OnnxInvalidArgument,
        OnnxInvalidProtobuf,
        OnnxNoSuchFile,
        OnnxRuntimeException,
    ) as exc:
        raise TTSModelError(
            "The Kokoro model or CUDA runtime could not be loaded. Check the "
            "ONNX model, voice file, CUDA 12, and cuDNN 9 dependencies."
        ) from exc


def available_voice_ids(model_path: Path, voices_path: Path) -> list[str]:
    storage_key = voices_path.parent.name
    if MODEL_KEY_PATTERN.fullmatch(storage_key):
        return list(_get_cached_voice_ids(storage_key, model_path, voices_path))
    return _load_kokoro(model_path, voices_path).get_voices()


def _get_cached_model(storage_key: str, model_path: Path, voices_path: Path) -> Any:
    with _MODEL_CACHE_LOCK:
        model = _MODEL_CACHE.get(storage_key)
        if model is None:
            model = _load_kokoro(model_path, voices_path)
            _MODEL_CACHE.clear()
            _VOICE_CACHE.clear()
            _MODEL_CACHE[storage_key] = model
        return model


def _get_cached_voice_ids(
    storage_key: str, model_path: Path, voices_path: Path
) -> frozenset[str]:
    with _MODEL_CACHE_LOCK:
        cached = _VOICE_CACHE.get(storage_key)
        if cached is None:
            model = _get_cached_model(storage_key, model_path, voices_path)
            cached = frozenset(model.get_voices())
            _VOICE_CACHE[storage_key] = cached
        return cached


def _encode_wav(samples: Any, sample_rate: int) -> bytes:
    pcm_samples = numpy.clip(samples, -1.0, 1.0)
    pcm_bytes = numpy.round(pcm_samples * 32767).astype("<i2").tobytes()
    output = io.BytesIO()
    with wave.open(output, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm_bytes)
    return output.getvalue()


def _synthesize_pytorch_kokoro(text: str, voice_id: str) -> bytes:
    """Kokoro PyTorch + misaki-zh: phiên âm tiếng Trung có thanh điệu đúng.

    kokoro-onnx chỉ phiên âm bằng espeak-ng (mất thanh điệu tiếng Trung),
    nên giọng Mandarin (`zm_*`/`zf_*`) phải đi qua KPipeline ngôn ngữ 'z'.
    """
    global _PYTORCH_PIPELINE
    with _PYTORCH_LOCK:
        if _PYTORCH_PIPELINE is None:
            os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
            os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")
            try:
                import torch
                from kokoro import KPipeline
            except ImportError as exc:
                raise TTSModelError(
                    "PyTorch Kokoro dependencies are not installed"
                ) from exc
            if not torch.cuda.is_available():
                raise TTSModelError("CUDA is unavailable for PyTorch Kokoro")
            from .cuda_context import ensure_cuda_context

            ensure_cuda_context()
            _PYTORCH_PIPELINE = KPipeline(lang_code="z", device="cuda")

        chunks = _PYTORCH_PIPELINE(text, voice=voice_id, speed=1.0)
        audios = [
            chunk.audio
            for chunk in chunks
            if getattr(chunk, "audio", None) is not None and len(chunk.audio) > 0
        ]
        if not audios:
            raise TTSModelError("PyTorch Kokoro produced no audio")
        return _encode_wav(numpy.concatenate(audios), 24000)


def synthesize_wav(
    storage_key: str,
    text: str,
    voice_id: str,
    language: str,
) -> bytes:
    if language == "zh" and voice_id.startswith(("zm_", "zf_")):
        try:
            return _synthesize_pytorch_kokoro(text, voice_id)
        except Exception:
            logger.warning(
                "PyTorch Kokoro failed for Mandarin voice %s; falling back to ONNX",
                voice_id,
                exc_info=True,
            )
    model_path, voices_path = model_files(storage_key)
    if not model_path.is_file() or not voices_path.is_file():
        raise TTSModelError("The configured local TTS model files are missing")

    model = _get_cached_model(storage_key, model_path, voices_path)
    if voice_id not in _get_cached_voice_ids(storage_key, model_path, voices_path):
        raise TTSModelError("The selected voice is not present in the model")

    from onnxruntime.capi.onnxruntime_pybind11_state import (
        Fail as OnnxFail,
        InvalidArgument as OnnxInvalidArgument,
        InvalidProtobuf as OnnxInvalidProtobuf,
        RuntimeException as OnnxRuntimeException,
    )

    try:
        samples, sample_rate = model.create(
            text,
            voice=voice_id,
            speed=1.0,
            lang="cmn" if language == "zh" else language,
        )
    except (
        OSError,
        RuntimeError,
        ValueError,
        OnnxFail,
        OnnxInvalidArgument,
        OnnxInvalidProtobuf,
        OnnxRuntimeException,
    ) as exc:
        raise TTSModelError(
            "The local TTS model could not synthesize this Chinese text"
        ) from exc

    return _encode_wav(samples, sample_rate)
