from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.services.llm.moderation import normalize_moderation_text


DatasetSplit = Literal["train", "validation", "test"]
DocumentStatus = Literal["draft", "active"]
TestCategory = Literal[
    "qa",
    "vocabulary",
    "grammar",
    "correction",
    "generation",
    "missing_evidence",
    "out_of_scope",
]


class KnowledgeDocumentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_name: str = Field(min_length=1, max_length=255)
    source_uri: str | None = Field(default=None, max_length=1024)
    license: str = Field(min_length=1, max_length=255)
    topic: str | None = Field(default=None, max_length=128)
    language: Literal["zh", "vi", "zh-vi"] = "zh"
    dataset_split: DatasetSplit = "train"
    status: DocumentStatus = "draft"
    content: str = Field(min_length=1, max_length=200_000)

    @field_validator("source_name", "license", "content")
    @classmethod
    def required_text_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("This field cannot be blank")
        return value.strip()

    @field_validator("source_uri")
    @classmethod
    def source_uri_is_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if normalized and not normalized.startswith(("https://", "http://")):
            raise ValueError("Source URI must use http or https")
        return normalized or None

    @field_validator("topic")
    @classmethod
    def topic_is_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


class KnowledgeDocumentSummary(BaseModel):
    id: int
    source_name: str
    source_uri: str | None
    license: str
    topic: str | None
    language: str
    dataset_split: DatasetSplit
    content_hash: str
    version: int
    status: DocumentStatus
    chunk_count: int
    created_at: datetime


class KnowledgeDocumentDetail(KnowledgeDocumentSummary):
    content: str


class KnowledgeDocumentListResponse(BaseModel):
    items: list[KnowledgeDocumentSummary]


class AIRuntimeInstructionsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(max_length=10000)

    @field_validator("content")
    @classmethod
    def content_is_normalized(cls, value: str) -> str:
        return value.strip()


class AIRuntimeInstructionsResponse(BaseModel):
    content: str
    updated_at: datetime | None = None


class AIProhibitedTermsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    terms: list[str] = Field(max_length=500)

    @field_validator("terms")
    @classmethod
    def terms_are_normalized_and_unique(cls, values: list[str]) -> list[str]:
        normalized_terms = []
        seen = set()
        for value in values:
            term = value.strip()
            if not term:
                raise ValueError("Terms cannot be blank")
            if len(term) > 128:
                raise ValueError("Terms cannot exceed 128 characters")
            normalized = normalize_moderation_text(term)
            if normalized not in seen:
                normalized_terms.append(term)
                seen.add(normalized)
        return normalized_terms


class AIProhibitedTermsResponse(BaseModel):
    terms: list[str]


class EvaluationCasePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=255)
    category: TestCategory
    input_text: str = Field(min_length=1, max_length=12_000)
    expected_answer: str | None = Field(default=None, max_length=20_000)
    rubric: str = Field(min_length=1, max_length=5_000)
    dataset_split: DatasetSplit = "test"
    source_name: str = Field(min_length=1, max_length=255)
    source_uri: str | None = Field(default=None, max_length=1024)
    license: str = Field(min_length=1, max_length=255)
    enabled: bool = True

    @field_validator("name", "input_text", "rubric", "source_name", "license")
    @classmethod
    def required_text_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("This field cannot be blank")
        return value.strip()

    @field_validator("source_uri")
    @classmethod
    def source_uri_is_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if normalized and not normalized.startswith(("https://", "http://")):
            raise ValueError("Source URI must use http or https")
        return normalized or None

    @field_validator("expected_answer")
    @classmethod
    def expected_answer_is_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


class EvaluationCaseResponse(EvaluationCasePayload):
    id: int
    created_at: datetime
    updated_at: datetime


class EvaluationCaseListResponse(BaseModel):
    items: list[EvaluationCaseResponse]


class AITestRunResponse(BaseModel):
    case_id: int
    model: str
    elapsed_ms: int
    expected_answer: str | None
    actual_answer: str
    citations: list[dict]


class ResearchStatusResponse(BaseModel):
    dataset_available: bool
    model_a_available: bool
    model_b_available: bool = False
    dataset: dict | None = None
    model_a: dict | None = None
    model_b: dict | None = None


class TrainingExamplePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=500)
    answer_zh: str = Field(min_length=1, max_length=500)
    answer_pinyin: str = Field(min_length=1, max_length=500)
    answer_vi: str = Field(min_length=1, max_length=1000)
    enabled: bool = True
    sort_order: int = Field(default=0, ge=0)

    @field_validator("question", "answer_zh", "answer_pinyin", "answer_vi")
    @classmethod
    def fields_are_stripped(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class TrainingExampleResponse(TrainingExamplePayload):
    id: int
    created_at: datetime
    updated_at: datetime


class TrainingExampleListResponse(BaseModel):
    items: list[TrainingExampleResponse]


class DatasetRecordPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str | None = Field(default=None, max_length=64)
    # Có thể để trống với Từ vựng/Ngữ pháp/Sửa câu của v4: pipeline tự điền câu hỏi chuẩn.
    user_text: str = Field(default="", max_length=2000)
    assistant_zh: str = Field(min_length=1, max_length=500)
    assistant_pinyin: str = Field(min_length=1, max_length=500)
    assistant_vi: str = Field(min_length=1, max_length=1000)
    category: str = Field(default="qa", max_length=64)
    topic: str = Field(default="general_travel", max_length=64)
    split: str | None = Field(default=None, max_length=32)
    split_group: str | None = Field(default=None, max_length=128)
    source_name: str | None = Field(default=None, max_length=255)
    source_uri: str | None = Field(default=None, max_length=1024)
    license: str | None = Field(default=None, max_length=255)
    usage: str | None = Field(default=None, max_length=32)
    # --- trường riêng theo nhóm của v4 ---
    term_zh: str | None = Field(default=None, max_length=64)
    term_pinyin: str | None = Field(default=None, max_length=128)
    term_vi: str | None = Field(default=None, max_length=255)
    part_of_speech: str | None = Field(default=None, max_length=32)
    pattern: str | None = Field(default=None, max_length=255)
    explanation_vi: str | None = Field(default=None, max_length=1000)
    wrong_zh: str | None = Field(default=None, max_length=500)
    is_correct: bool | None = None
    error_type: str | None = Field(default=None, max_length=32)
    scenario_vi: str | None = Field(default=None, max_length=500)
    role_user: str | None = Field(default=None, max_length=128)
    role_assistant: str | None = Field(default=None, max_length=128)
    turns: list[dict] | None = Field(default=None, max_length=12)


class DatasetRecordsResponse(BaseModel):
    version: str
    split: str
    total: int
    items: list[dict]
    page: int = 1
    page_size: int = 20
    total_pages: int = 1


class HumanScorePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    grammar_correctness: int | None = Field(default=None, ge=0, le=2)
    semantic_correctness: int | None = Field(default=None, ge=0, le=2)
    context_fit: int | None = Field(default=None, ge=0, le=2)
    naturalness: int | None = Field(default=None, ge=0, le=2)
    usefulness: int | None = Field(default=None, ge=0, le=2)
    grounding: int | None = Field(default=None, ge=0, le=2)


class HumanScoreResponse(HumanScorePayload):
    id: int
    record_id: str
    model: str
    scored_by: str | None = None
    created_at: datetime
    updated_at: datetime


class CsvImportResponse(BaseModel):
    imported_rows: int
    output_records: int
    by_split: dict
    errors: list[str]
    output_file: str
    quota_present: int | None = None
    quota_required: int | None = None


class TTSModelMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=255)
    source_uri: str | None = Field(default=None, max_length=1024)
    license: str = Field(min_length=1, max_length=255)

    @field_validator("name", "license")
    @classmethod
    def required_text_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("This field cannot be blank")
        return value.strip()

    @field_validator("source_uri")
    @classmethod
    def source_uri_is_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if normalized and not normalized.startswith(("https://", "http://")):
            raise ValueError("Source URI must use http or https")
        return normalized or None


class TTSVoicePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model_id: int = Field(gt=0)
    voice_id: str = Field(min_length=4, max_length=64)
    display_name: str = Field(min_length=1, max_length=120)
    gender: Literal["male", "female"]
    language: Literal["zh"] = "zh"
    active: bool = True

    @field_validator("display_name")
    @classmethod
    def display_name_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Display name cannot be blank")
        return value.strip()


class TTSVoiceUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str = Field(min_length=1, max_length=120)
    gender: Literal["male", "female"]
    active: bool

    @field_validator("display_name")
    @classmethod
    def display_name_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Display name cannot be blank")
        return value.strip()


class TTSSynthesisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=2000)
    voice_id: int = Field(gt=0)

    @field_validator("text")
    @classmethod
    def text_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Text cannot be blank")
        return value.strip()


class TTSPreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    voice_id: str = Field(min_length=4, max_length=64)


class TTSModelResponse(BaseModel):
    id: int
    name: str
    source_uri: str | None
    license: str
    available_voice_ids: list[str]
    active: bool
    voice_count: int = 0
    created_at: datetime


class TTSModelListResponse(BaseModel):
    items: list[TTSModelResponse]


class TTSVoiceResponse(BaseModel):
    id: int
    model_id: int
    model_name: str
    voice_id: str
    display_name: str
    gender: Literal["male", "female"]
    language: Literal["zh"]
    active: bool
    created_at: datetime


class TTSVoiceListResponse(BaseModel):
    items: list[TTSVoiceResponse]
