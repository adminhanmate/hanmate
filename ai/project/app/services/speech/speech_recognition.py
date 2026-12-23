import io
import logging
import os
import threading

import numpy as np

logger = logging.getLogger(__name__)

ASR_MODEL_NAME = os.getenv("AI_ASR_MODEL", "openai/whisper-base")
SAMPLE_RATE = 16000
MAX_AUDIO_SECONDS = 30

_lock = threading.Lock()
_model = None
_processor = None
_device = None


class AudioInputError(ValueError):
    pass


class SpeechRecognitionError(RuntimeError):
    pass


def _load_model():
    global _model, _processor, _device

    if _model is not None and _processor is not None:
        return _model, _processor, _device

    try:
        import torch
    except ImportError as exc:
        raise SpeechRecognitionError(
            "Speech recognition dependencies are not installed"
        ) from exc

    if not torch.cuda.is_available():
        raise SpeechRecognitionError(
            "A CUDA-capable GPU is required for speech recognition; "
            "CPU fallback is disabled."
        )

    try:
        from huggingface_hub.errors import HTTPError as HubHTTPError
        from transformers import WhisperForConditionalGeneration, WhisperProcessor
    except ImportError as exc:
        raise SpeechRecognitionError(
            "Speech recognition dependencies are not installed"
        ) from exc

    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")
    device = "cuda"
    dtype = torch.float16

    try:
        from app.services.speech.cuda_context import ensure_cuda_context

        ensure_cuda_context()
        processor = WhisperProcessor.from_pretrained(ASR_MODEL_NAME)
        model = WhisperForConditionalGeneration.from_pretrained(
            ASR_MODEL_NAME,
            torch_dtype=dtype,
        )
        model.generation_config.language = "chinese"
        model.generation_config.task = "transcribe"
        model.to(device)
        model.eval()
    except (
        HubHTTPError,
        OSError,
        RuntimeError,
        ValueError,
    ) as exc:
        logger.exception("Could not load local speech model %s", ASR_MODEL_NAME)
        raise SpeechRecognitionError(
            "The local speech model could not be loaded. Check model access, "
            "network connectivity for the initial download, and available memory."
        ) from exc

    _model = model
    _processor = processor
    _device = device
    return _model, _processor, _device


def speech_model_status() -> dict[str, str | bool]:
    return {
        "asr_model": ASR_MODEL_NAME,
        "asr_model_loaded": _model is not None,
        "asr_device": _device or "not_loaded",
    }


def _generate_transcript(
    model,
    processor,
    device: str,
    waveform: np.ndarray,
    max_new_tokens: int = 128,
) -> str:
    import torch

    inputs = processor(
        waveform,
        sampling_rate=SAMPLE_RATE,
        return_tensors="pt",
    )
    input_features = inputs.input_features.to(
        device=device,
        dtype=model.dtype,
    )
    with torch.inference_mode():
        # Câu luyện ngắn (≤30s): greedy + giới hạn token giúp giải mã
        # nhanh và xác định, tránh beam-search/fallback sampling mặc định.
        predicted_ids = model.generate(
            input_features,
            max_new_tokens=max_new_tokens,
            num_beams=1,
            do_sample=False,
            temperature=None,
            language="chinese",
            task="transcribe",
        )
    return processor.batch_decode(
        predicted_ids,
        skip_special_tokens=True,
        clean_up_tokenization_spaces=False,
    )[0].strip()


def warmup_speech_model() -> dict[str, str | bool]:
    with _lock:
        model, processor, device = _load_model()
        try:
            # Một lượt giải mã giả 1 giây để nạp kernel CUDA cho lần ghi âm đầu,
            # tránh việc người dùng phải chờ chi phí khởi tạo suy luận.
            _generate_transcript(
                model,
                processor,
                device,
                np.zeros(SAMPLE_RATE, dtype=np.float32),
                max_new_tokens=1,
            )
        except Exception:
            logger.warning("Speech warmup inference failed", exc_info=True)
    return speech_model_status()


def decode_audio(audio_bytes: bytes) -> np.ndarray:
    if not audio_bytes:
        raise AudioInputError("Audio recording is empty")

    try:
        import av

        container = av.open(io.BytesIO(audio_bytes), mode="r")
        audio_stream = next(iter(container.streams.audio), None)
        if audio_stream is None:
            raise AudioInputError("The recording contains no audio stream")

        resampler = av.AudioResampler(
            format="s16",
            layout="mono",
            rate=SAMPLE_RATE,
        )
        chunks = []
        sample_count = 0

        for frame in container.decode(audio_stream):
            for resampled_frame in resampler.resample(frame):
                samples = resampled_frame.to_ndarray().reshape(-1)
                sample_count += samples.size
                if sample_count > SAMPLE_RATE * MAX_AUDIO_SECONDS:
                    raise AudioInputError(
                        f"Audio must be {MAX_AUDIO_SECONDS} seconds or shorter"
                    )
                chunks.append(samples)

        for resampled_frame in resampler.resample(None):
            samples = resampled_frame.to_ndarray().reshape(-1)
            sample_count += samples.size
            if sample_count > SAMPLE_RATE * MAX_AUDIO_SECONDS:
                raise AudioInputError(
                    f"Audio must be {MAX_AUDIO_SECONDS} seconds or shorter"
                )
            chunks.append(samples)
    except AudioInputError:
        raise
    except ImportError as exc:
        raise SpeechRecognitionError(
            "The audio decoder dependency is not installed"
        ) from exc
    except (av.error.FFmpegError, OSError, ValueError) as exc:
        raise AudioInputError(
            "The recording format is invalid or could not be decoded"
        ) from exc

    if not chunks:
        raise AudioInputError("The recording contains no decodable audio")

    return np.concatenate(chunks).astype(np.float32) / 32768.0


def transcribe_audio(audio_bytes: bytes) -> str:
    waveform = decode_audio(audio_bytes)

    with _lock:
        model, processor, device = _load_model()
        try:
            transcript = _generate_transcript(model, processor, device, waveform)
        except (OSError, RuntimeError, ValueError) as exc:
            logger.exception("Local speech recognition failed")
            raise SpeechRecognitionError(
                "The local speech model could not transcribe this recording"
            ) from exc

    if not transcript:
        raise AudioInputError("No Chinese speech could be recognized")
    return transcript
