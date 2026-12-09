import asyncio
import hashlib
import logging
import re
import shutil
import uuid
from pathlib import Path
from typing import NoReturn

import mysql.connector
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from fastapi.responses import Response
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from ..admin_auth import require_admin
from ..admin_schemas import (
    TTSModelListResponse,
    TTSModelMetadata,
    TTSModelResponse,
    TTSPreviewRequest,
    TTSSynthesisRequest,
    TTSVoiceListResponse,
    TTSVoicePayload,
    TTSVoiceResponse,
    TTSVoiceUpdatePayload,
)
from ..database import DatabaseConfigurationError
from ..services.tts import (
    TTSModelError,
    available_voice_ids,
    create_model_directory,
    model_files,
    remove_model_directory,
    synthesize_wav,
)
from ..tts_repositories import (
    create_tts_model,
    create_tts_voice,
    delete_tts_model,
    delete_tts_voice,
    get_tts_model,
    get_tts_voice,
    list_tts_models,
    list_tts_voices,
    update_tts_voice,
)

logger = logging.getLogger(__name__)
MAX_ONNX_BYTES = 1_000_000_000
MAX_VOICES_BYTES = 300_000_000
VOICE_ID_PATTERN = re.compile(r"^z[fm]_[a-z0-9_]{1,48}$")

router = APIRouter(prefix="/api/v1/tts", tags=["tts"])
admin_router = APIRouter(
    prefix="/api/v1/admin",
    tags=["admin-tts"],
    dependencies=[Depends(require_admin)],
)


def _raise_database_error(
    exc: DatabaseConfigurationError | mysql.connector.Error,
) -> NoReturn:
    if isinstance(exc, DatabaseConfigurationError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI MySQL database is not configured",
        ) from exc

    if isinstance(exc, mysql.connector.ProgrammingError) and exc.errno == 1146:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "AI database schema is outdated. Rerun "
                "ai/project/scripts/setup_mysql.py with a MySQL administrator."
            ),
        ) from exc

    logger.exception("AI TTS database operation failed")
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="AI MySQL database is unavailable",
    ) from exc


def _preview_text(voice_id: str) -> str:
    name = "李慕婉" if voice_id.startswith("zf_") else "王林"
    return (
        f"你好，我是{name}。很高兴能陪伴你。人生如梦，岁月如歌。"
        "有些相遇，注定难以忘怀。无论前方有多少困难，都不要忘记自己的初心。"
    )


async def _save_upload(
    upload: UploadFile,
    target: Path,
    limit: int,
) -> str:
    total_size = 0
    digest = hashlib.sha256()
    try:
        with target.open("xb") as destination:
            while chunk := await upload.read(1024 * 1024):
                total_size += len(chunk)
                if total_size > limit:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"{upload.filename} exceeds the upload size limit",
                    )
                digest.update(chunk)
                destination.write(chunk)
    except Exception:
        target.unlink(missing_ok=True)
        raise

    if total_size == 0:
        target.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{upload.filename} is empty",
        )
    return digest.hexdigest()


@router.get("/voices", response_model=TTSVoiceListResponse)
def get_available_tts_voices():
    try:
        return {"items": list_tts_voices(active_only=True)}
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.post("/synthesize")
async def synthesize_speech(payload: TTSSynthesisRequest):
    try:
        voice = get_tts_voice(payload.voice_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if voice is None or not voice["active"] or not voice["model_active"]:
        raise HTTPException(status_code=404, detail="TTS voice is not available")

    try:
        audio = await run_in_threadpool(
            synthesize_wav,
            voice["storage_key"],
            payload.text,
            voice["voice_id"],
            voice["language"],
        )
    except TTSModelError as exc:
        logger.exception("Local TTS synthesis failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    return Response(
        content=audio,
        media_type="audio/wav",
        headers={"Cache-Control": "no-store"},
    )


@admin_router.get("/tts-models", response_model=TTSModelListResponse)
def get_admin_tts_models():
    try:
        return {"items": list_tts_models()}
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@admin_router.post(
    "/tts-models",
    response_model=TTSModelResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_tts_model(
    name: str = Form(...),
    license: str = Form(...),
    source_uri: str | None = Form(default=None),
    model_file: UploadFile = File(...),
    voices_file: UploadFile = File(...),
):
    try:
        metadata = TTSModelMetadata(
            name=name,
            license=license,
            source_uri=source_uri,
        )
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=exc.errors(),
        ) from exc

    if Path(model_file.filename or "").suffix.lower() != ".onnx":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a Kokoro ONNX model file (.onnx)",
        )
    if Path(voices_file.filename or "").suffix.lower() != ".bin":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload the matching Kokoro voice pack (.bin)",
        )

    storage_key = uuid.uuid4().hex
    model_directory = None
    model_saved = False
    try:
        model_directory = create_model_directory(storage_key)
        model_path, voices_path = model_files(storage_key)
        model_sha256 = await _save_upload(
            model_file,
            model_path,
            MAX_ONNX_BYTES,
        )
        voices_sha256 = await _save_upload(
            voices_file,
            voices_path,
            MAX_VOICES_BYTES,
        )
        try:
            voice_ids = await run_in_threadpool(
                available_voice_ids,
                model_path,
                voices_path,
            )
        except TTSModelError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
        mandarin_voice_ids = sorted(
            voice_id
            for voice_id in voice_ids
            if VOICE_ID_PATTERN.fullmatch(voice_id)
        )
        if not mandarin_voice_ids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The uploaded voice pack contains no Mandarin voices",
            )

        try:
            model = await run_in_threadpool(
                create_tts_model,
                {
                    "name": metadata.name,
                    "storage_key": storage_key,
                    "source_uri": metadata.source_uri,
                    "license": metadata.license,
                    "model_sha256": model_sha256,
                    "voices_sha256": voices_sha256,
                    "available_voice_ids": mandarin_voice_ids,
                },
            )
        except (DatabaseConfigurationError, mysql.connector.Error) as exc:
            _raise_database_error(exc)
        model_saved = True
        return model
    finally:
        if (
            not model_saved
            and model_directory is not None
            and model_directory.exists()
        ):
            shutil.rmtree(model_directory)


@admin_router.delete(
    "/tts-models/{model_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_tts_model(model_id: int) -> None:
    try:
        storage_key = delete_tts_model(model_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if storage_key is None:
        raise HTTPException(status_code=404, detail="TTS model not found")
    try:
        remove_model_directory(storage_key)
    except OSError as exc:
        logger.exception("Could not remove deleted local TTS model files")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="TTS model record was deleted but local file cleanup failed",
        ) from exc


@admin_router.post("/tts-models/{model_id}/preview")
async def preview_tts_model(model_id: int, payload: TTSPreviewRequest):
    try:
        model = get_tts_model(model_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if model is None:
        raise HTTPException(status_code=404, detail="TTS model not found")
    if payload.voice_id not in model["available_voice_ids"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Voice ID is not included in the uploaded voice pack",
        )

    try:
        audio = await run_in_threadpool(
            synthesize_wav,
            model["storage_key"],
            _preview_text(payload.voice_id),
            payload.voice_id,
            "zh",
        )
    except TTSModelError as exc:
        logger.exception("Local TTS preview failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    return Response(
        content=audio,
        media_type="audio/wav",
        headers={"Cache-Control": "no-store"},
    )


@admin_router.get("/tts-voices", response_model=TTSVoiceListResponse)
def get_admin_tts_voices():
    try:
        return {"items": list_tts_voices()}
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@admin_router.post(
    "/tts-models/{model_id}/voices",
    response_model=TTSVoiceResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_tts_voice(model_id: int, payload: TTSVoicePayload):
    if payload.model_id != model_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="model_id in the URL and body must match",
        )
    if not VOICE_ID_PATTERN.fullmatch(payload.voice_id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Select a Mandarin Kokoro speaker ID",
        )
    expected_prefix = "zf_" if payload.gender == "female" else "zm_"
    if not payload.voice_id.startswith(expected_prefix):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Voice ID prefix does not match the selected gender",
        )

    try:
        model = get_tts_model(model_id)
        if model is None:
            raise HTTPException(status_code=404, detail="TTS model not found")
        if payload.voice_id not in model["available_voice_ids"]:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Voice ID is not included in the uploaded voice pack",
            )
        voice = create_tts_voice(payload.model_dump())
    except mysql.connector.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This speaker is already registered for the model",
        ) from exc
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if voice is None:
        raise HTTPException(status_code=404, detail="TTS model not found")
    return voice


@admin_router.put(
    "/tts-voices/{voice_record_id}",
    response_model=TTSVoiceResponse,
)
def edit_tts_voice(
    voice_record_id: int,
    payload: TTSVoiceUpdatePayload,
):
    current_voice = None
    try:
        current_voice = get_tts_voice(voice_record_id)
        if current_voice is None:
            raise HTTPException(status_code=404, detail="TTS voice not found")
        expected_prefix = "zf_" if payload.gender == "female" else "zm_"
        if not current_voice["voice_id"].startswith(expected_prefix):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Voice gender cannot be changed to the other profile",
            )
        voice = update_tts_voice(
            voice_record_id,
            payload.model_dump(),
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if voice is None:
        raise HTTPException(status_code=404, detail="TTS voice not found")
    return voice


@admin_router.delete(
    "/tts-voices/{voice_record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_tts_voice(voice_record_id: int) -> None:
    try:
        deleted = delete_tts_voice(voice_record_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if not deleted:
        raise HTTPException(status_code=404, detail="TTS voice not found")
