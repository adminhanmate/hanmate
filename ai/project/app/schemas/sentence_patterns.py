from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.services.learning.sentence_patterns import PatternError, parse_pattern


class SentencePatternPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pattern: str = Field(min_length=1, max_length=255)
    title: str = Field(min_length=1, max_length=255)
    explanation: str = Field(default="", max_length=1000)
    example_zh: str = Field(default="", max_length=500)
    example_pinyin: str = Field(default="", max_length=500)
    example_vi: str = Field(default="", max_length=1000)
    course_id: str | None = Field(default=None, max_length=64)
    course_title: str | None = Field(default=None, max_length=255)
    lesson_id: str | None = Field(default=None, max_length=64)
    lesson_title: str | None = Field(default=None, max_length=255)
    enabled: bool = True

    @field_validator(
        "pattern", "title", "explanation", "example_zh", "example_pinyin", "example_vi",
    )
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("course_id", "course_title", "lesson_id", "lesson_title", mode="before")
    @classmethod
    def blank_to_none(cls, value: object) -> object:
        # Id khóa học/bài học bên backend chính có thể là số → lưu dạng chuỗi.
        if value is None:
            return None
        if isinstance(value, int) and not isinstance(value, bool):
            value = str(value)
        if isinstance(value, str):
            return value.strip() or None
        return value

    @field_validator("pattern")
    @classmethod
    def pattern_is_valid(cls, value: str) -> str:
        try:
            parse_pattern(value)
        except PatternError as exc:
            raise ValueError(str(exc)) from exc
        return value

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value: str) -> str:
        if not value:
            raise ValueError("Tên cấu trúc không được để trống.")
        return value


class SentencePatternResponse(SentencePatternPayload):
    id: int
    created_by: str
    created_by_role: str
    training_record_id: str | None = None
    training_version: str | None = None
    created_at: datetime
    updated_at: datetime


class SentencePatternListResponse(BaseModel):
    items: list[SentencePatternResponse]


class SentenceAnalyzePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=500)
    # Thử với một mẫu chưa lưu (khi đang nhập form); bỏ trống thì dùng các mẫu đang bật.
    pattern: str | None = Field(default=None, max_length=255)


class SentenceAnalyzeResponse(BaseModel):
    structure: dict[str, Any] | None
