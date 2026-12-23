import asyncio
import json
import logging
import threading
from typing import NoReturn
from uuid import UUID

import mysql.connector
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from app.core.auth import require_user
from app.repositories.admin import (
    get_ai_prohibited_terms,
    get_ai_runtime_instructions,
)
from app.core.database import DatabaseConfigurationError
from app.repositories.conversations import (
    add_assistant_message,
    add_conversation_turn,
    add_user_message,
    assistant_metadata,
    create_conversation,
    get_conversation,
    get_ai_user_preferences,
    list_conversations,
    set_random_conversation_scenario,
    update_ai_user_preferences,
)
from app.services.llm.scenarios import SCENARIOS
from app.repositories.sentence_patterns import get_enabled_sentence_patterns
from app.services.learning.sentence_patterns import (
    analyze_sentence,
    chinese_line,
    prompt_guidance,
)
from app.services.llm.moderation import contains_prohibited_term
from app.services.llm.conversation_model import (
    AIInputTooLongError,
    AIModelError,
    MODEL_NAME,
    fallback_for_missing_knowledge,
    generate_reply,
    generate_reply_stream,
    get_common_translation_reply,
    has_cited_learning_history,
    is_explicit_chinese_translation_request,
    is_fallback_reply,
    learner_suggestion,
    reply_confidence,
    reply_source,
    resolve_random_setup_turn,
)
from app.services.llm.knowledge_base import retrieve_relevant_knowledge
from app.services.llm.roleplay import is_roleplay_conversation
from app.services.llm.training_examples import find_training_example_reply
from app.repositories.training_examples import get_enabled_training_examples
from app.services.llm.user_preferences import (
    extract_address_preferences,
    is_address_preference_request,
)
from app.services.speech.speech_recognition import (
    AudioInputError,
    SpeechRecognitionError,
    transcribe_audio,
)
from app.schemas.learner import (
    AIUserPreferencesPayload,
    AIUserPreferencesResponse,
    ConversationCreate,
    ConversationDetail,
    ConversationListResponse,
    ConversationResponse,
    ConversationTurnResponse,
    MessageResponse,
    UserMessageCreate,
    VoiceTurnResponse,
)

logger = logging.getLogger(__name__)
MAX_AUDIO_BYTES = 10 * 1024 * 1024
router = APIRouter(
    prefix="/api/v1/conversations",
    tags=["conversations"],
)
MODERATION_NOTICE = (
    "这条回复已被安全过滤，请换一种表达。"
    "\nPinyin: Zhè tiáo huífù yǐ bèi ānquán guòlǜ, qǐng huàn yì zhǒng biǎodá."
    "\nTiếng Việt: Phản hồi đã bị ẩn do vi phạm quy tắc từ ngữ. "
    "Vui lòng diễn đạt theo cách khác."
)


def _redact_prohibited_assistant_messages(
    conversation: dict,
    prohibited_terms: list[str],
) -> None:
    for message in conversation.get("messages", []):
        if (
            message.get("role") == "assistant"
            and contains_prohibited_term(
                message.get("content", ""),
                prohibited_terms,
            )
        ):
            message["content"] = MODERATION_NOTICE
            message["task_type"] = "moderation_notice"
            message["citations"] = []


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

    logger.exception("Conversation database operation failed")
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="AI MySQL database is unavailable",
    ) from exc


@router.post(
    "",
    response_model=ConversationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation_endpoint(
    request: ConversationCreate,
    current_user: dict = Depends(require_user),
) -> ConversationResponse:
    """Create a conversation in the local AI database."""
    try:
        if request.display_name:
            update_ai_user_preferences(
                current_user["sub"],
                AIUserPreferencesPayload(display_name=request.display_name),
            )
        return create_conversation(request, current_user["sub"])
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.get("", response_model=ConversationListResponse)
def list_conversations_endpoint(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(require_user),
) -> ConversationListResponse:
    """List the current user's non-deleted conversations."""
    try:
        items = list_conversations(current_user["sub"], limit, offset)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    return ConversationListResponse(items=items, limit=limit, offset=offset)


@router.get(
    "/preferences",
    response_model=AIUserPreferencesResponse,
)
def get_user_preferences_endpoint(
    current_user: dict = Depends(require_user),
) -> AIUserPreferencesResponse:
    try:
        return get_ai_user_preferences(current_user["sub"])
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.put(
    "/preferences",
    response_model=AIUserPreferencesResponse,
)
def update_user_preferences_endpoint(
    request: AIUserPreferencesPayload,
    current_user: dict = Depends(require_user),
) -> AIUserPreferencesResponse:
    try:
        return update_ai_user_preferences(current_user["sub"], request)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.get("/{conversation_id}", response_model=ConversationDetail)
def get_conversation_endpoint(
    conversation_id: UUID,
    current_user: dict = Depends(require_user),
) -> ConversationDetail:
    """Return one of the current user's conversations and its messages."""
    try:
        conversation = get_conversation(
            str(conversation_id),
            current_user["sub"],
        )
        if conversation is not None:
            _redact_prohibited_assistant_messages(
                conversation,
                get_ai_prohibited_terms(),
            )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return conversation


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_user_message_endpoint(
    conversation_id: UUID,
    request: UserMessageCreate,
    current_user: dict = Depends(require_user),
) -> MessageResponse:
    """Persist a user message without invoking an AI model."""
    try:
        conversation = get_conversation(
            str(conversation_id),
            current_user["sub"],
        )
        if conversation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        prohibited_terms = get_ai_prohibited_terms()
        if contains_prohibited_term(request.content, prohibited_terms):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Tin nhắn có từ ngữ không được phép. Vui lòng chỉnh sửa.",
            )
        message = add_user_message(str(conversation_id), request)
    except HTTPException:
        raise
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if message is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return message


def _raise_model_error(exc: AIModelError) -> NoReturn:
    logger.exception("AI conversation generation failed")
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=str(exc),
    ) from exc


def _raise_generation_input_error(exc: AIInputTooLongError) -> NoReturn:
    raise HTTPException(
        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        detail=str(exc),
    ) from exc


def _load_sentence_patterns() -> list[dict]:
    """Cấu trúc câu đang bật; lỗi đọc DB thì bỏ qua (tách câu chỉ là phần phụ)."""
    try:
        return get_enabled_sentence_patterns()
    except (DatabaseConfigurationError, mysql.connector.Error):
        logger.warning("Could not load sentence patterns", exc_info=True)
        return []


def _with_pattern_guidance(admin_instructions: str, user_text: str | None, patterns: list[dict]) -> str:
    guidance = prompt_guidance(user_text, patterns)
    return "\n\n".join(part for part in (admin_instructions, guidance) if part)


def _message_structures(
    user_text: str | None,
    answer: str,
    patterns: list[dict],
    moderated: bool,
) -> tuple[dict | None, dict | None]:
    """Tách câu người dùng và dòng chữ Hán của câu AI theo cấu trúc câu khớp nhất."""
    if not patterns:
        return None, None
    user_structure = analyze_sentence(user_text or "", patterns)
    assistant_structure = None if moderated else analyze_sentence(chinese_line(answer), patterns)
    return user_structure, assistant_structure


def _training_example_reply(content: str) -> str | None:
    """Tra cứu câu trả lời huấn luyện; lỗi DB không được chặn hội thoại thường."""
    try:
        examples = get_enabled_training_examples()
    except (DatabaseConfigurationError, mysql.connector.Error):
        logger.warning("AI training examples unavailable; continuing without them", exc_info=True)
        return None
    return find_training_example_reply(content, examples)


def _generate_and_save_turn(
    conversation_id: str,
    request: UserMessageCreate,
    external_user_id: str,
) -> ConversationTurnResponse:
    try:
        conversation = get_conversation(conversation_id, external_user_id)
        if conversation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        prohibited_terms = get_ai_prohibited_terms()
        _redact_prohibited_assistant_messages(conversation, prohibited_terms)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if contains_prohibited_term(request.content, prohibited_terms):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tin nhắn có từ ngữ không được phép. Vui lòng chỉnh sửa.",
        )

    try:
        preferences = get_ai_user_preferences(external_user_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    conversation["user_preferences"] = preferences
    sentence_patterns = _load_sentence_patterns()

    if is_address_preference_request(request.content):
        requested_preferences = extract_address_preferences(request.content)
        if requested_preferences:
            try:
                preferences = update_ai_user_preferences(
                    external_user_id,
                    AIUserPreferencesPayload(**requested_preferences),
                )
            except (DatabaseConfigurationError, mysql.connector.Error) as exc:
                _raise_database_error(exc)
            conversation["user_preferences"] = preferences
            answer = (
                "好的，我会按你的偏好称呼你。\n"
                "Pinyin: Hǎo de, wǒ huì àn nǐ de piānhào chēnghu nǐ.\n"
                "Tiếng Việt: Được, từ giờ mình sẽ xưng "
                f"{preferences['assistant_pronoun']} và gọi bạn là "
                f"{preferences['user_pronoun']}."
            )
            assistant_task_type = "address_preference_updated"
        else:
            answer = (
                "你希望我怎么称呼你？\n"
                "Pinyin: Nǐ xīwàng wǒ zěnme chēnghu nǐ?\n"
                "Tiếng Việt: Bạn muốn AI tự xưng là gì và gọi bạn là gì? "
                "Hãy nêu riêng "
                "hai cách xưng hô, ví dụ: AI xưng “em”, gọi bạn là “anh”."
            )
            assistant_task_type = "address_preference_clarification"
        try:
            saved_messages = add_conversation_turn(
                conversation_id,
                request.content,
                answer,
                request.task_type or "conversation",
                MODEL_NAME,
                [],
                assistant_task_type=assistant_task_type,
                assistant_source="template",
            )
        except (DatabaseConfigurationError, mysql.connector.Error) as exc:
            _raise_database_error(exc)
        if saved_messages is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        return ConversationTurnResponse(
            user_message=saved_messages[0],
            assistant_message=saved_messages[1],
        )

    setup_reply = None
    assistant_task_type = None
    if conversation["mode"] == "random":
        setup_reply, selected_scenario, assistant_task_type = (
            resolve_random_setup_turn(conversation, request.content)
        )
        if selected_scenario:
            try:
                saved_scenario = set_random_conversation_scenario(
                    conversation_id,
                    external_user_id,
                    selected_scenario,
                )
            except (DatabaseConfigurationError, mysql.connector.Error) as exc:
                _raise_database_error(exc)
            if saved_scenario is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Conversation not found",
                )
            if saved_scenario != selected_scenario:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="The conversation topic has already been selected",
                )
            conversation["scenario"] = selected_scenario

    scenario = SCENARIOS.get(conversation.get("scenario") or "", {})
    knowledge_query = " ".join(
        part
        for part in (
            request.content,
            scenario.get("title"),
            scenario.get("description"),
        )
        if part
    )
    knowledge_context = []
    suggestion = None
    common_translation = get_common_translation_reply(request.content)
    try:
        if setup_reply is not None:
            answer = setup_reply
        elif common_translation is not None:
            answer = common_translation
            assistant_task_type = "common_translation"
        elif (
            training_reply := _training_example_reply(request.content)
        ) is not None:
            answer = training_reply
            assistant_task_type = "training_example"
        elif is_roleplay_conversation(conversation):
            # Đóng vai không dùng trích dẫn tài liệu: câu trả lời là lời thoại trong vai.
            suggestion = learner_suggestion(conversation, request.content)
            answer = generate_reply(
                conversation,
                request.content,
                learner_suggestion=suggestion,
            )
        else:
            knowledge_context = retrieve_relevant_knowledge(knowledge_query)
            if (
                conversation["mode"] not in {"topic", "random"}
                and not knowledge_context
                and not has_cited_learning_history(conversation)
                and not is_explicit_chinese_translation_request(
                    request.content
                )
            ):
                answer = fallback_for_missing_knowledge(conversation)
            else:
                admin_instructions = _with_pattern_guidance(
                    get_ai_runtime_instructions(), request.content, sentence_patterns,
                )
                answer = generate_reply(
                    conversation,
                    request.content,
                    knowledge_context=knowledge_context,
                    admin_instructions=admin_instructions,
                )
    except AIInputTooLongError as exc:
        _raise_generation_input_error(exc)
    except AIModelError as exc:
        _raise_model_error(exc)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    # Đọc độ tin cậy sau bước kiểm duyệt: câu bị thay bằng thông báo kiểm duyệt
    # (hoặc câu soạn sẵn/fallback) là str thường nên không có độ tin cậy.
    moderated_reply = contains_prohibited_term(answer, prohibited_terms)
    if moderated_reply:
        answer = MODERATION_NOTICE
    confidence = reply_confidence(answer)
    source = "moderation" if moderated_reply else reply_source(answer)
    user_structure, assistant_structure = _message_structures(
        (suggestion or {}).get("zh") or request.content, answer, sentence_patterns, moderated_reply,
    )

    try:
        saved_messages = add_conversation_turn(
            conversation_id,
            request.content,
            answer,
            request.task_type or "conversation",
            MODEL_NAME,
            (
                []
                if moderated_reply or is_fallback_reply(answer)
                else [item["citation"] for item in knowledge_context]
            ),
            assistant_task_type=(
                "moderation_notice"
                if moderated_reply
                else assistant_task_type
            ),
            assistant_confidence=confidence,
            assistant_source=source,
            user_structure=user_structure,
            assistant_structure=assistant_structure,
            user_suggestion=suggestion,
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if saved_messages is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return ConversationTurnResponse(
        user_message=saved_messages[0],
        assistant_message=saved_messages[1],
    )


def _sse_event(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False, default=str)}\n\n"


def _load_stream_context(
    conversation_id: str,
    content: str,
    external_user_id: str,
) -> tuple[dict, list[str]]:
    try:
        conversation = get_conversation(conversation_id, external_user_id)
        if conversation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        prohibited_terms = get_ai_prohibited_terms()
        _redact_prohibited_assistant_messages(conversation, prohibited_terms)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if contains_prohibited_term(content, prohibited_terms):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tin nhắn có từ ngữ không được phép. Vui lòng chỉnh sửa.",
        )

    try:
        conversation["user_preferences"] = get_ai_user_preferences(external_user_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    return conversation, prohibited_terms


async def _stream_turn_events(
    conversation_id: str,
    content: str,
    task_type: str | None,
    external_user_id: str,
    transcript: str | None = None,
):
    """SSE: {"type":"delta","text":...} ... {"type":"done",...} hoặc {"type":"error","detail":...}."""
    try:
        conversation, prohibited_terms = await run_in_threadpool(
            _load_stream_context, conversation_id, content, external_user_id
        )
    except HTTPException as exc:
        yield _sse_event({"type": "error", "detail": exc.detail})
        return

    # Các luồng đặc biệt đã có logic lưu riêng: chạy nguyên hàm cũ rồi phát kết quả như một delta.
    delegate_special = is_address_preference_request(content)
    if conversation["mode"] == "random" and not delegate_special:
        setup_reply, selected_scenario, _task = resolve_random_setup_turn(
            conversation, content
        )
        delegate_special = setup_reply is not None or selected_scenario is not None
    common_translation = get_common_translation_reply(content)

    if delegate_special:
        try:
            result = await run_in_threadpool(
                _generate_and_save_turn,
                conversation_id,
                UserMessageCreate(content=content, task_type=task_type),
                external_user_id,
            )
        except HTTPException as exc:
            yield _sse_event({"type": "error", "detail": exc.detail})
            return
        yield _sse_event({"type": "delta", "text": result.assistant_message.content})
        yield _sse_event(
            {
                "type": "done",
                "transcript": transcript,
                "user_message": result.user_message.model_dump(mode="json"),
                "assistant_message": result.assistant_message.model_dump(mode="json"),
            }
        )
        return

    assistant_task_type = None
    knowledge_context: list[dict] = []
    answer: str | None = None
    suggestion: dict | None = None
    roleplay = is_roleplay_conversation(conversation)
    sentence_patterns = await run_in_threadpool(_load_sentence_patterns)
    if common_translation is not None:
        answer = common_translation
        assistant_task_type = "common_translation"
    else:
        training_reply = await run_in_threadpool(_training_example_reply, content)
        scenario = SCENARIOS.get(conversation.get("scenario") or "", {})
        knowledge_query = " ".join(
            part
            for part in (content, scenario.get("title"), scenario.get("description"))
            if part
        )
        try:
            # Đóng vai không dùng trích dẫn tài liệu: câu trả lời là lời thoại trong vai.
            knowledge_context = [] if roleplay else await run_in_threadpool(
                retrieve_relevant_knowledge, knowledge_query
            )
        except (DatabaseConfigurationError, mysql.connector.Error):
            yield _sse_event({"type": "error", "detail": "AI MySQL database is unavailable"})
            return

        if training_reply is not None:
            answer = training_reply
            assistant_task_type = "training_example"
        elif (
            not knowledge_context
            and not has_cited_learning_history(conversation)
            and not is_explicit_chinese_translation_request(content)
            and conversation["mode"] not in {"topic", "random"}
        ):
            answer = fallback_for_missing_knowledge(conversation)
        else:
            if roleplay:
                suggestion = await run_in_threadpool(learner_suggestion, conversation, content)
                if suggestion:
                    yield _sse_event({"type": "suggestion", "suggestion": suggestion})
            try:
                admin_instructions = _with_pattern_guidance(
                    await run_in_threadpool(get_ai_runtime_instructions),
                    content,
                    sentence_patterns,
                )
            except (DatabaseConfigurationError, mysql.connector.Error):
                yield _sse_event({"type": "error", "detail": "AI MySQL database is unavailable"})
                return

            loop = asyncio.get_running_loop()
            queue: asyncio.Queue = asyncio.Queue()

            def worker() -> None:
                try:
                    for kind, payload in generate_reply_stream(
                        conversation,
                        content,
                        knowledge_context=knowledge_context,
                        admin_instructions=admin_instructions,
                        learner_suggestion=suggestion,
                    ):
                        loop.call_soon_threadsafe(queue.put_nowait, (kind, payload))
                except Exception as exc:  # noqa: BLE001 - báo qua SSE
                    loop.call_soon_threadsafe(queue.put_nowait, ("error", exc))

            threading.Thread(target=worker, daemon=True).start()
            while True:
                kind, payload = await queue.get()
                if kind == "delta":
                    yield _sse_event({"type": "delta", "text": payload})
                elif kind == "error":
                    detail = (
                        payload.detail
                        if isinstance(payload, HTTPException)
                        else "The local text model could not generate a response"
                    )
                    if isinstance(payload, AIInputTooLongError):
                        detail = "Tin nhắn quá dài cho ngữ cảnh của AI. Hãy rút ngắn rồi thử lại."
                    yield _sse_event({"type": "error", "detail": detail})
                    return
                elif kind == "final":
                    answer = payload
                    break

    moderated_reply = contains_prohibited_term(answer, prohibited_terms)
    if moderated_reply:
        answer = MODERATION_NOTICE
    confidence = reply_confidence(answer)
    source = "moderation" if moderated_reply else reply_source(answer)
    user_structure, assistant_structure = _message_structures(
        (suggestion or {}).get("zh") or content, answer, sentence_patterns, moderated_reply,
    )

    try:
        saved_messages = await run_in_threadpool(
            add_conversation_turn,
            conversation_id,
            content,
            answer,
            task_type or "conversation",
            MODEL_NAME,
            []
            if moderated_reply or is_fallback_reply(answer)
            else [item["citation"] for item in knowledge_context],
            assistant_task_type=(
                "moderation_notice" if moderated_reply else assistant_task_type
            ),
            assistant_confidence=confidence,
            assistant_source=source,
            user_structure=user_structure,
            assistant_structure=assistant_structure,
            user_suggestion=suggestion,
        )
    except (DatabaseConfigurationError, mysql.connector.Error):
        yield _sse_event({"type": "error", "detail": "AI MySQL database is unavailable"})
        return
    except HTTPException as exc:
        yield _sse_event({"type": "error", "detail": exc.detail})
        return

    if saved_messages is None:
        yield _sse_event({"type": "error", "detail": "Conversation not found"})
        return
    yield _sse_event(
        {
            "type": "done",
            "transcript": transcript,
            "user_message": MessageResponse(**saved_messages[0]).model_dump(mode="json"),
            "assistant_message": MessageResponse(**saved_messages[1]).model_dump(mode="json"),
        }
    )


@router.post("/{conversation_id}/turns/stream")
async def create_conversation_turn_stream_endpoint(
    conversation_id: UUID,
    request_body: UserMessageCreate,
    current_user: dict = Depends(require_user),
):
    return StreamingResponse(
        _stream_turn_events(
            str(conversation_id),
            request_body.content,
            request_body.task_type,
            current_user["sub"],
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/{conversation_id}/voice-turn/stream")
async def create_voice_turn_stream_endpoint(
    conversation_id: UUID,
    request: Request,
    current_user: dict = Depends(require_user),
):
    audio = await _read_limited_audio(request)
    try:
        transcript = await run_in_threadpool(transcribe_audio, audio)
    except AudioInputError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except SpeechRecognitionError as exc:
        logger.exception("Local speech recognition failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    return StreamingResponse(
        _stream_turn_events(
            str(conversation_id),
            transcript,
            "speaking",
            current_user["sub"],
            transcript=transcript,
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post(
    "/{conversation_id}/start",
    response_model=MessageResponse,
)
def start_conversation_endpoint(
    conversation_id: UUID,
    current_user: dict = Depends(require_user),
) -> MessageResponse:
    """Generate the assistant's opening turn for a practice conversation."""
    try:
        conversation = get_conversation(
            str(conversation_id),
            current_user["sub"],
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    try:
        conversation["user_preferences"] = get_ai_user_preferences(
            current_user["sub"]
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if conversation["messages"]:
        first_message = conversation["messages"][0]
        if first_message["role"] == "assistant":
            try:
                _redact_prohibited_assistant_messages(
                    conversation,
                    get_ai_prohibited_terms(),
                )
            except (DatabaseConfigurationError, mysql.connector.Error) as exc:
                _raise_database_error(exc)
            return first_message
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The conversation has already started",
        )

    scenario = SCENARIOS.get(conversation.get("scenario") or "", {})
    try:
        knowledge_context = (
            []
            if conversation["mode"] == "random"
            else retrieve_relevant_knowledge(
                " ".join(
                    part
                    for part in (
                        scenario.get("title"),
                        scenario.get("description"),
                    )
                    if part
                )
            )
        )
        if (
            conversation["mode"] not in {"topic", "random"}
            and not knowledge_context
            and not has_cited_learning_history(conversation)
        ):
            opening = fallback_for_missing_knowledge(conversation)
        else:
            opening = generate_reply(
                conversation,
                start=True,
                knowledge_context=knowledge_context,
                admin_instructions=(
                    get_ai_runtime_instructions()
                    if conversation["mode"] != "random"
                    else ""
                ),
            )
        prohibited_terms = get_ai_prohibited_terms()
    except AIModelError as exc:
        _raise_model_error(exc)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    moderated_opening = contains_prohibited_term(opening, prohibited_terms)
    if moderated_opening:
        opening = MODERATION_NOTICE

    try:
        message = add_assistant_message(
            str(conversation_id),
            opening,
            (
                "moderation_notice"
                if moderated_opening
                else "random_language_question"
                if conversation["mode"] == "random"
                else "conversation_opening"
            ),
            assistant_metadata(
                MODEL_NAME,
                reply_confidence(opening),
                None
                if moderated_opening
                else analyze_sentence(chinese_line(opening), _load_sentence_patterns()),
                "moderation" if moderated_opening else reply_source(opening),
            ),
            (
                []
                if moderated_opening or is_fallback_reply(opening)
                else [item["citation"] for item in knowledge_context]
            ),
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    if message is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return message


@router.post(
    "/{conversation_id}/turns",
    response_model=ConversationTurnResponse,
)
def create_conversation_turn_endpoint(
    conversation_id: UUID,
    request: UserMessageCreate,
    current_user: dict = Depends(require_user),
) -> ConversationTurnResponse:
    """Generate and persist a complete text conversation turn."""
    return _generate_and_save_turn(
        str(conversation_id),
        request,
        current_user["sub"],
    )


async def _read_limited_audio(request: Request) -> bytes:
    content_type = request.headers.get("content-type", "").split(";", 1)[0]
    if not content_type.startswith("audio/"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Send an audio recording",
        )

    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > MAX_AUDIO_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Audio recording exceeds the 10 MB limit",
                )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Content-Length must be an integer",
            ) from exc

    chunks = []
    total_size = 0
    async for chunk in request.stream():
        total_size += len(chunk)
        if total_size > MAX_AUDIO_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Audio recording exceeds the 10 MB limit",
            )
        chunks.append(chunk)

    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Audio recording is empty",
        )
    return b"".join(chunks)


@router.post(
    "/{conversation_id}/voice-turn",
    response_model=VoiceTurnResponse,
)
async def create_voice_turn_endpoint(
    conversation_id: UUID,
    request: Request,
    current_user: dict = Depends(require_user),
) -> VoiceTurnResponse:
    """Transcribe local audio, generate a reply, and save both messages."""
    audio = await _read_limited_audio(request)
    try:
        transcript = await run_in_threadpool(transcribe_audio, audio)
    except AudioInputError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except SpeechRecognitionError as exc:
        logger.exception("Local speech recognition failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    turn = await run_in_threadpool(
        _generate_and_save_turn,    
        str(conversation_id),
        UserMessageCreate(content=transcript, task_type="speaking"),
        current_user["sub"],
    )
    return VoiceTurnResponse(
        transcript=transcript,
        user_message=turn.user_message,
        assistant_message=turn.assistant_message,
    )
