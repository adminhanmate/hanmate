import logging
import tempfile
import time
from pathlib import Path
from typing import NoReturn

import mysql.connector
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse

from ..admin_auth import require_admin
from ..admin_repositories import (
    create_evaluation_case,
    create_knowledge_document,
    delete_evaluation_case,
    delete_knowledge_document,
    get_ai_prohibited_terms,
    get_ai_runtime_instructions,
    get_evaluation_case,
    get_knowledge_document,
    list_evaluation_cases,
    list_knowledge_documents,
    replace_ai_prohibited_terms,
    update_ai_runtime_instructions,
    update_evaluation_case,
    update_knowledge_document,
)
from ..admin_schemas import (
    AIProhibitedTermsPayload,
    AIProhibitedTermsResponse,
    AIRuntimeInstructionsPayload,
    AIRuntimeInstructionsResponse,
    AITestRunResponse,
    EvaluationCaseListResponse,
    EvaluationCasePayload,
    EvaluationCaseResponse,
    KnowledgeDocumentDetail,
    KnowledgeDocumentListResponse,
    KnowledgeDocumentPayload,
    CsvImportResponse,
    KnowledgeDocumentSummary,
    ResearchStatusResponse,
    TrainingExampleListResponse,
    TrainingExamplePayload,
    TrainingExampleResponse,
)
from ..training_example_repositories import (
    create_ai_training_example,
    delete_ai_training_example,
    list_ai_training_examples,
    update_ai_training_example,
)
from ..csv_import import merge_with_base, read_csv_records
from ..dataset_pipeline import load_jsonl, write_jsonl
from ..admin_schemas import DatasetRecordPayload, DatasetRecordsResponse
from ..admin_schemas import HumanScorePayload, HumanScoreResponse
from ..evaluation_score_repositories import (
    list_evaluation_human_scores,
    upsert_evaluation_human_score,
)
from ..services.evaluation import load_evaluation_results
from ..services.dataset_admin import (
    CURRENT_VERSION,
    dataset_quota,
    rebuild_version,
    source_path,
    version_profile,
    build_topic_documents,
    dataset_pairplot_features,
    create_dataset_record,
    delete_dataset_record,
    list_dataset_records,
    list_dataset_versions,
    search_dataset_records,
    update_dataset_record,
)
from ..database import DatabaseConfigurationError
from ..services.conversation_model import (
    AIInputTooLongError,
    AIModelError,
    MODEL_NAME,
    generate_reply,
    is_fallback_reply,
)
from ..services.knowledge_base import retrieve_relevant_knowledge
from ..services.research_status import get_research_status

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/api/v1/admin",
    tags=["admin-ai"],
    dependencies=[Depends(require_admin)],
)


@router.get(
    "/ai-prohibited-terms",
    response_model=AIProhibitedTermsResponse,
)
def list_ai_prohibited_terms() -> AIProhibitedTermsResponse:
    try:
        return AIProhibitedTermsResponse(terms=get_ai_prohibited_terms())
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.put(
    "/ai-prohibited-terms",
    response_model=AIProhibitedTermsResponse,
)
def put_ai_prohibited_terms(
    request: AIProhibitedTermsPayload,
) -> AIProhibitedTermsResponse:
    try:
        return replace_ai_prohibited_terms(request)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.get(
    "/ai-instructions",
    response_model=AIRuntimeInstructionsResponse,
)
def get_ai_instructions() -> AIRuntimeInstructionsResponse:
    try:
        return AIRuntimeInstructionsResponse(
            content=get_ai_runtime_instructions()
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.put(
    "/ai-instructions",
    response_model=AIRuntimeInstructionsResponse,
)
def put_ai_instructions(
    request: AIRuntimeInstructionsPayload,
) -> AIRuntimeInstructionsResponse:
    try:
        return update_ai_runtime_instructions(request.content)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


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

    logger.exception("AI administration database operation failed")
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="AI MySQL database is unavailable",
    ) from exc


@router.get(
    "/ai-documents",
    response_model=KnowledgeDocumentListResponse,
)
def list_ai_documents(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> KnowledgeDocumentListResponse:
    try:
        return KnowledgeDocumentListResponse(
            items=list_knowledge_documents(limit, offset)
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.post(
    "/ai-documents",
    response_model=KnowledgeDocumentDetail,
    status_code=status.HTTP_201_CREATED,
)
def create_ai_document(
    request: KnowledgeDocumentPayload,
) -> KnowledgeDocumentDetail:
    try:
        return create_knowledge_document(request)
    except mysql.connector.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An identical document version already exists",
        ) from exc
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.get(
    "/ai-documents/{document_id}",
    response_model=KnowledgeDocumentDetail,
)
def get_ai_document(document_id: int) -> KnowledgeDocumentDetail:
    try:
        document = get_knowledge_document(document_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if document is None:
        raise HTTPException(status_code=404, detail="AI document not found")
    return document


@router.put(
    "/ai-documents/{document_id}",
    response_model=KnowledgeDocumentDetail,
)
def update_ai_document(
    document_id: int,
    request: KnowledgeDocumentPayload,
) -> KnowledgeDocumentDetail:
    try:
        document = update_knowledge_document(document_id, request)
    except mysql.connector.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An identical document version already exists",
        ) from exc
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if document is None:
        raise HTTPException(status_code=404, detail="AI document not found")
    return document


@router.delete(
    "/ai-documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_ai_document(document_id: int) -> None:
    try:
        deleted = delete_knowledge_document(document_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if not deleted:
        raise HTTPException(status_code=404, detail="AI document not found")


@router.get(
    "/ai-tests",
    response_model=EvaluationCaseListResponse,
)
def list_ai_tests(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> EvaluationCaseListResponse:
    try:
        return EvaluationCaseListResponse(
            items=list_evaluation_cases(limit, offset)
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.post(
    "/ai-tests",
    response_model=EvaluationCaseResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_ai_test(
    request: EvaluationCasePayload,
) -> EvaluationCaseResponse:
    try:
        return create_evaluation_case(request)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.put(
    "/ai-tests/{case_id}",
    response_model=EvaluationCaseResponse,
)
def update_ai_test(
    case_id: int,
    request: EvaluationCasePayload,
) -> EvaluationCaseResponse:
    try:
        case = update_evaluation_case(case_id, request)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if case is None:
        raise HTTPException(status_code=404, detail="AI test case not found")
    return case


@router.delete(
    "/ai-tests/{case_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_ai_test(case_id: int) -> None:
    try:
        deleted = delete_evaluation_case(case_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if not deleted:
        raise HTTPException(status_code=404, detail="AI test case not found")


@router.get(
    "/ai-training-examples",
    response_model=TrainingExampleListResponse,
)
def list_ai_training_examples_endpoint() -> TrainingExampleListResponse:
    try:
        return TrainingExampleListResponse(items=list_ai_training_examples())
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.post(
    "/ai-training-examples",
    response_model=TrainingExampleResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_ai_training_example_endpoint(
    payload: TrainingExamplePayload,
) -> TrainingExampleResponse:
    try:
        return TrainingExampleResponse(
            **create_ai_training_example(payload.model_dump())
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)


@router.put(
    "/ai-training-examples/{example_id}",
    response_model=TrainingExampleResponse,
)
def update_ai_training_example_endpoint(
    example_id: int,
    payload: TrainingExamplePayload,
) -> TrainingExampleResponse:
    try:
        result = update_ai_training_example(example_id, payload.model_dump())
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="AI training example not found",
        )
    return TrainingExampleResponse(**result)


@router.delete(
    "/ai-training-examples/{example_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_ai_training_example_endpoint(example_id: int) -> None:
    try:
        deleted = delete_ai_training_example(example_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="AI training example not found",
        )


DATASETS_DIR = Path(__file__).resolve().parents[2] / "datasets"


def _dataset_error(exc: Exception) -> HTTPException:
    if isinstance(exc, KeyError):
        return HTTPException(status_code=404, detail="Dataset record not found")
    if isinstance(exc, FileNotFoundError):
        return HTTPException(status_code=404, detail="Dataset version not found")
    return HTTPException(status_code=422, detail=str(exc))


@router.get("/dataset-records/versions", response_model=dict)
def list_dataset_versions_endpoint() -> dict:
    return {"versions": list_dataset_versions(DATASETS_DIR)}


@router.get("/dataset-pairplot", response_model=dict)
def dataset_pairplot_endpoint(version: str = Query(CURRENT_VERSION)) -> dict:
    try:
        features = dataset_pairplot_features(DATASETS_DIR, version)
    except (ValueError, FileNotFoundError) as exc:
        raise _dataset_error(exc) from exc
    return {"version": version, "total": len(features), "features": features}


@router.get("/dataset-records", response_model=DatasetRecordsResponse)
def list_dataset_records_endpoint(
    version: str = Query(CURRENT_VERSION),
    split: str = Query("test"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    q: str = Query(""),
    topic: str = Query("", max_length=64),
    category: str = Query("", max_length=64),
) -> DatasetRecordsResponse:
    try:
        items, total = search_dataset_records(
            DATASETS_DIR, version, split, query=q, page=page, page_size=page_size,
            topic=topic, category=category,
        )
    except (ValueError, FileNotFoundError) as exc:
        raise _dataset_error(exc) from exc
    total_pages = max((total + page_size - 1) // page_size, 1)
    return DatasetRecordsResponse(
        version=version,
        split=split,
        total=total,
        items=items,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.post(
    "/dataset-records",
    response_model=dict,
    status_code=status.HTTP_201_CREATED,
)
def create_dataset_record_endpoint(
    payload: DatasetRecordPayload,
    version: str = Query(CURRENT_VERSION),
) -> dict:
    try:
        return create_dataset_record(DATASETS_DIR, version, payload.model_dump())
    except (ValueError, FileNotFoundError, KeyError) as exc:
        raise _dataset_error(exc) from exc


@router.put("/dataset-records/{version}/{record_id}", response_model=dict)
def update_dataset_record_endpoint(
    version: str,
    record_id: str,
    payload: DatasetRecordPayload,
) -> dict:
    try:
        return update_dataset_record(
            DATASETS_DIR, version, record_id, payload.model_dump()
        )
    except (ValueError, FileNotFoundError, KeyError) as exc:
        raise _dataset_error(exc) from exc


@router.delete(
    "/dataset-records/{version}/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_dataset_record_endpoint(version: str, record_id: str) -> None:
    try:
        delete_dataset_record(DATASETS_DIR, version, record_id)
    except (ValueError, FileNotFoundError, KeyError) as exc:
        raise _dataset_error(exc) from exc


@router.get("/dataset-quota", response_model=dict)
def dataset_quota_endpoint(version: str = Query(CURRENT_VERSION)) -> dict:
    """Bảng hạn mức 6 chủ đề × 6 nhóm (20 mẫu/ô) và mẫu kiểm tra phạm vi của bản v4."""
    try:
        return dataset_quota(DATASETS_DIR, version)
    except (ValueError, FileNotFoundError) as exc:
        raise _dataset_error(exc) from exc


CSV_TEMPLATES_DIR = DATASETS_DIR / "templates" / "v4"


def _csv_templates() -> list[Path]:
    if not CSV_TEMPLATES_DIR.is_dir():
        return []
    return sorted(
        path for path in CSV_TEMPLATES_DIR.iterdir()
        if path.suffix in {".csv", ".md"} and path.is_file()
    )


@router.get("/dataset-csv-templates", response_model=dict)
def list_dataset_csv_templates() -> dict:
    return {
        "templates": [
            {"name": path.name, "size": path.stat().st_size}
            for path in _csv_templates()
        ]
    }


@router.get("/dataset-csv-templates/{name}")
def download_dataset_csv_template(name: str) -> FileResponse:
    # Chỉ trả file có trong danh sách mẫu (chặn ../ và tên tùy ý).
    template = next((path for path in _csv_templates() if path.name == name), None)
    if template is None:
        raise HTTPException(status_code=404, detail="CSV template not found")
    media_type = "text/csv; charset=utf-8" if template.suffix == ".csv" else "text/markdown; charset=utf-8"
    return FileResponse(template, media_type=media_type, filename=template.name)


@router.post("/dataset-documents/import-built", response_model=dict)
def import_built_dataset_documents_endpoint(
    version: str = Query(CURRENT_VERSION),
) -> dict:
    """Gom mẫu train của một phiên bản dataset theo chủ đề -> tài liệu kho tri thức."""
    try:
        records = list_dataset_records(DATASETS_DIR, version, "train")
    except (ValueError, FileNotFoundError) as exc:
        raise _dataset_error(exc) from exc

    documents = build_topic_documents(records, version)
    created = 0
    updated = 0
    try:
        existing = {
            (doc["source_name"], doc["topic"]): doc
            for doc in list_knowledge_documents(500, 0)
        }
        for document in documents:
            payload = KnowledgeDocumentPayload(**document)
            key = (document["source_name"], document["topic"])
            if key in existing:
                update_knowledge_document(existing[key]["id"], payload)
                updated += 1
            else:
                create_knowledge_document(payload)
                created += 1
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    return {
        "created": created,
        "updated": updated,
        "topics": [doc["topic"] for doc in documents],
        "records": len(records),
        "version": version,
    }


@router.post(
    "/dataset-csv-import",
    response_model=CsvImportResponse,
)
async def import_dataset_csv(
    file: UploadFile = File(...),
    source: str = Form(""),
    license: str = Form(""),
    split: str = Form("train"),
) -> CsvImportResponse:
    """Nhập CSV dữ liệu huấn luyện từ trang admin, gộp vào bản dữ liệu hiện hành (v4).

    Dòng có cùng mã với mẫu đã có sẽ cập nhật mẫu đó; dòng lỗi được báo lại và
    không làm mất mẫu cũ. Sau khi gộp, train/validation/test và manifest được
    build lại để bảng hạn mức cập nhật ngay.
    """
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=422, detail="Chỉ chấp nhận file .csv")
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File CSV vượt quá giới hạn 10MB")
    if not content.strip():
        raise HTTPException(status_code=422, detail="File CSV trống")

    target_path = source_path(DATASETS_DIR, CURRENT_VERSION)
    if not target_path.exists():
        raise HTTPException(
            status_code=409,
            detail="Chưa có travel_zh_v4.jsonl; chạy scripts/migrate_dataset_v4.py trước.",
        )

    with tempfile.NamedTemporaryFile("wb", suffix=".csv", delete=False) as tmp:
        tmp.write(content)
        tmp_path = Path(tmp.name)
    try:
        imported = read_csv_records(
            tmp_path,
            default_source=source,
            default_license=license,
            default_split=split or "train",
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    finally:
        tmp_path.unlink(missing_ok=True)

    profile, seed = version_profile(CURRENT_VERSION)
    cleaned, manifest, errors = merge_with_base(
        load_jsonl(target_path),
        imported,
        profile=profile,
        version="hanmate-travel-zh-v4",
        seed=seed,
    )
    # File nguồn không lưu "split": v4 luôn chia lại phân tầng khi build.
    write_jsonl(target_path, [
        {key: value for key, value in record.items() if key != "split"}
        for record in cleaned
    ])
    manifest = rebuild_version(DATASETS_DIR, CURRENT_VERSION)
    quota = manifest.get("quota") or {}
    return CsvImportResponse(
        imported_rows=len(imported),
        output_records=len(cleaned),
        by_split=manifest["by_split"],
        errors=errors,
        output_file=target_path.name,
        quota_present=quota.get("present"),
        quota_required=quota.get("required"),
    )


@router.get("/evaluation-results", response_model=dict)
def evaluation_results_endpoint() -> dict:
    evaluation_dir = Path(__file__).resolve().parents[2] / "datasets" / "evaluation"
    try:
        human_scores = list_evaluation_human_scores()
    except (DatabaseConfigurationError, mysql.connector.Error):
        logger.warning("Human evaluation scores unavailable; showing auto scores only", exc_info=True)
        human_scores = []
    return load_evaluation_results(evaluation_dir, human_scores=human_scores)


@router.put(
    "/evaluation-results/scores/{record_id}/{model}",
    response_model=HumanScoreResponse,
)
def upsert_evaluation_score_endpoint(
    record_id: str,
    model: str,
    payload: HumanScorePayload,
    current_user: dict = Depends(require_admin),
) -> HumanScoreResponse:
    if model not in {"baseline", "model-b"}:
        raise HTTPException(status_code=422, detail="Model must be baseline or model-b")
    try:
        result = upsert_evaluation_human_score(
            record_id, model, payload.model_dump(), current_user.get("sub")
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)
    return HumanScoreResponse(**result)


@router.get(
    "/research-status",
    response_model=ResearchStatusResponse,
)
def research_status() -> ResearchStatusResponse:
    return ResearchStatusResponse(**get_research_status())


@router.post(
    "/ai-tests/{case_id}/run",
    response_model=AITestRunResponse,
)
def run_ai_test(case_id: int) -> AITestRunResponse:
    try:
        case = get_evaluation_case(case_id)
        if case is None:
            raise HTTPException(
                status_code=404,
                detail="AI test case not found",
            )
        if not case["enabled"]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This AI test case is disabled",
            )
        if case["dataset_split"] != "test":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Only independent test-split cases can be run",
            )

        retrieved = retrieve_relevant_knowledge(case["input_text"])
        admin_instructions = get_ai_runtime_instructions()
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _raise_database_error(exc)

    started_at = time.perf_counter()
    try:
        answer = generate_reply(
            {"mode": "chat", "scenario": None, "messages": []},
            case["input_text"],
            knowledge_context=retrieved,
            admin_instructions=admin_instructions,
        )
    except AIInputTooLongError as exc:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=str(exc),
        ) from exc
    except AIModelError as exc:
        logger.exception("AI test execution failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    return AITestRunResponse(
        case_id=case_id,
        model=MODEL_NAME,
        elapsed_ms=round((time.perf_counter() - started_at) * 1000),
        expected_answer=case["expected_answer"],
        actual_answer=answer,
        citations=(
            []
            if is_fallback_reply(answer)
            else [item["citation"] for item in retrieved]
        ),
    )
