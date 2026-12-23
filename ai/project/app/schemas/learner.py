import re
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.services.llm.scenarios import SCENARIOS


class ConversationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=255)
    mode: Literal["chat", "topic", "random"] = "chat"
    scenario: str | None = Field(default=None, max_length=64)
    display_name: str | None = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def topic_mode_requires_known_scenario(self):
        if self.mode == "topic" and self.scenario not in SCENARIOS:
            raise ValueError("topic mode requires a supported scenario")
        if self.scenario is not None and self.scenario not in SCENARIOS:
            raise ValueError("scenario is not supported")
        if self.display_name is not None:
            self.display_name = " ".join(self.display_name.split())
        return self


class AIUserPreferencesPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=100)
    assistant_pronoun: str | None = Field(default=None, max_length=32)
    user_pronoun: str | None = Field(default=None, max_length=32)

    @field_validator("display_name")
    @classmethod
    def display_name_is_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = " ".join(value.split())
        return normalized or None

    @field_validator("assistant_pronoun", "user_pronoun")
    @classmethod
    def pronoun_is_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = " ".join(value.split())
        if not normalized or re.fullmatch(r"[\w][\w\s'-]{0,31}", normalized) is None:
            raise ValueError(
                "Pronouns must contain only letters, numbers, spaces, "
                "apostrophes, or hyphens"
            )
        return normalized


class AIUserPreferencesResponse(BaseModel):
    display_name: str | None
    assistant_pronoun: str
    user_pronoun: str


class UserMessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=12000)
    task_type: str | None = Field(default=None, max_length=32)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("content cannot be blank")
        return value


class MessageResponse(BaseModel):
    id: int
    conversation_id: UUID
    sequence_no: int
    role: Literal["user", "assistant", "system"]
    task_type: str | None
    content: str
    citations: Any | None
    metadata: Any | None
    created_at: datetime


class ConversationResponse(BaseModel):
    id: UUID
    title: str | None
    mode: str
    scenario: str | None
    status: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0


class ConversationDetail(ConversationResponse):
    messages: list[MessageResponse]


class ConversationListResponse(BaseModel):
    items: list[ConversationResponse]
    limit: int
    offset: int


class ConversationTurnResponse(BaseModel):
    user_message: MessageResponse
    assistant_message: MessageResponse


class VoiceTurnResponse(ConversationTurnResponse):
    transcript: str


class SentencePracticeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=300)

    @field_validator("text")
    @classmethod
    def text_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("text must not be blank")
        return value


class PracticeSentence(BaseModel):
    zh: str
    pinyin: str
    vi: str
    source: Literal["dataset", "model", "rule"]
    vi_source: str | None = None


class PracticeCorrection(BaseModel):
    type: str
    wrong: str
    correct: str
    message: str


class SentencePracticeResponse(BaseModel):
    input_language: Literal["vi", "zh"]
    input: str
    status: Literal["translated", "correct", "corrected", "unsure"]
    sentence: PracticeSentence | None
    corrections: list[PracticeCorrection]
    grammar: dict[str, Any] | None
    explanation: str
    notices: list[str]
