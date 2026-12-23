import {
  ACCESS_TOKEN_REFRESHED_EVENT,
  refreshApi,
} from '../auth/auth.api';
import { xhrRequestWithProgress } from '../../services/api/xhrRequest';
import {
  createAIInvalidResponseError,
  createAIResponseError,
  createAIUnreachableError,
} from '../ai/services/aiErrors';

const API_BASE = (
  import.meta.env.VITE_AI_API_BASE_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '');
// refreshApi() đã tự gộp các lời gọi đồng thời (và khóa giữa các tab).
const refreshAccessToken = () => refreshApi().catch(() => null);

async function fetchWithAccessToken(url, accessToken, options) {
  const send = (token) => {
    const requestOptions = {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    };
    return options.onUploadProgress
      ? xhrRequestWithProgress(url, requestOptions)
      : fetch(url, requestOptions);
  };

  const response = await send(accessToken);
  if (response.status !== 401) return response;

  const refreshedSession = await refreshAccessToken();
  if (!refreshedSession?.accessToken) return response;

  window.dispatchEvent(
    new CustomEvent(ACCESS_TOKEN_REFRESHED_EVENT, {
      detail: { accessToken: refreshedSession.accessToken },
    }),
  );
  return send(refreshedSession.accessToken);
}

async function request(path, accessToken, options = {}) {
  if (!accessToken) {
    throw new Error('Phiên quản trị đã hết hạn. Hãy đăng nhập lại.');
  }

  let response;
  try {
    response = await fetchWithAccessToken(`${API_BASE}${path}`, accessToken, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body && !(options.body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw createAIUnreachableError(error);
    }
    throw error;
  }

  if (response.status === 204) return null;

  const responseText = await response.text();
  let payload = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }

  if (!response.ok) {
    throw createAIResponseError({ status: response.status, detail: payload?.detail });
  }
  if (!payload) {
    throw createAIInvalidResponseError('AI service returned an empty response');
  }
  return payload;
}

async function requestAudio(path, accessToken, body, signal) {
  let response;
  try {
    response = await fetchWithAccessToken(
      `${API_BASE}${path}`,
      accessToken,
      {
        method: 'POST',
        headers: {
          Accept: 'audio/wav',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
      },
    );
  } catch (error) {
    if (error instanceof TypeError) {
      throw createAIUnreachableError(error);
    }
    throw error;
  }

  if (!response.ok) {
    const responseText = await response.text();
    let payload = null;
    if (responseText) {
      try {
        payload = JSON.parse(responseText);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    throw createAIResponseError({ status: response.status, detail: payload?.detail });
  }

  const audio = await response.blob();
  if (!audio.size || audio.type !== 'audio/wav') {
    throw createAIInvalidResponseError('AI service returned an invalid speech audio file.');
  }
  return URL.createObjectURL(audio);
}

function listQuery({ limit = 100, offset = 0 } = {}) {
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  return `?${query.toString()}`;
}

export function listAIDocumentsApi(accessToken, pagination) {
  return request(
    `/api/v1/admin/ai-documents${listQuery(pagination)}`,
    accessToken,
  );
}

export function getAIRuntimeInstructionsApi(accessToken) {
  return request('/api/v1/admin/ai-instructions', accessToken);
}

export function updateAIRuntimeInstructionsApi(accessToken, content) {
  return request('/api/v1/admin/ai-instructions', accessToken, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
}

export function getAIProhibitedTermsApi(accessToken) {
  return request('/api/v1/admin/ai-prohibited-terms', accessToken);
}

export function updateAIProhibitedTermsApi(accessToken, terms) {
  return request('/api/v1/admin/ai-prohibited-terms', accessToken, {
    method: 'PUT',
    body: JSON.stringify({ terms }),
  });
}

export function getAIDocumentApi(accessToken, documentId) {
  return request(
    `/api/v1/admin/ai-documents/${encodeURIComponent(documentId)}`,
    accessToken,
  );
}

export function createAIDocumentApi(accessToken, document) {
  return request('/api/v1/admin/ai-documents', accessToken, {
    method: 'POST',
    body: JSON.stringify(document),
  });
}

export function updateAIDocumentApi(accessToken, documentId, document) {
  return request(
    `/api/v1/admin/ai-documents/${encodeURIComponent(documentId)}`,
    accessToken,
    { method: 'PUT', body: JSON.stringify(document) },
  );
}

export function deleteAIDocumentApi(accessToken, documentId) {
  return request(
    `/api/v1/admin/ai-documents/${encodeURIComponent(documentId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export function listAITestCasesApi(accessToken, pagination) {
  return request(
    `/api/v1/admin/ai-tests${listQuery(pagination)}`,
    accessToken,
  );
}

export function createAITestCaseApi(accessToken, testCase) {
  return request('/api/v1/admin/ai-tests', accessToken, {
    method: 'POST',
    body: JSON.stringify(testCase),
  });
}

export function updateAITestCaseApi(accessToken, caseId, testCase) {
  return request(
    `/api/v1/admin/ai-tests/${encodeURIComponent(caseId)}`,
    accessToken,
    { method: 'PUT', body: JSON.stringify(testCase) },
  );
}

export function deleteAITestCaseApi(accessToken, caseId) {
  return request(
    `/api/v1/admin/ai-tests/${encodeURIComponent(caseId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export function getEvaluationResultsApi(accessToken) {
  return request('/api/v1/admin/evaluation-results', accessToken);
}

export function putEvaluationScoreApi(accessToken, recordId, model, scores) {
  return request(
    `/api/v1/admin/evaluation-results/scores/${encodeURIComponent(recordId)}/${encodeURIComponent(model)}`,
    accessToken,
    { method: 'PUT', body: JSON.stringify(scores) },
  );
}

export function getDatasetPairplotApi(accessToken, version = 'v4') {
  return request(
    `/api/v1/admin/dataset-pairplot?version=${encodeURIComponent(version)}`,
    accessToken,
  );
}

export function getResearchStatusApi(accessToken) {
  return request('/api/v1/admin/research-status', accessToken);
}

export function listAITrainingExamplesApi(accessToken) {
  return request('/api/v1/admin/ai-training-examples', accessToken);
}

export function createAITrainingExampleApi(accessToken, example) {
  return request('/api/v1/admin/ai-training-examples', accessToken, {
    method: 'POST',
    body: JSON.stringify(example),
  });
}

export function updateAITrainingExampleApi(accessToken, exampleId, example) {
  return request(
    `/api/v1/admin/ai-training-examples/${encodeURIComponent(exampleId)}`,
    accessToken,
    { method: 'PUT', body: JSON.stringify(example) },
  );
}

export function deleteAITrainingExampleApi(accessToken, exampleId) {
  return request(
    `/api/v1/admin/ai-training-examples/${encodeURIComponent(exampleId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export function listDatasetVersionsApi(accessToken) {
  return request('/api/v1/admin/dataset-records/versions', accessToken);
}

export function listDatasetRecordsApi(accessToken, {
  version, split, page = 1, pageSize = 20, q = '', topic = '', category = '',
}) {
  const query = new URLSearchParams({
    version, split, page: String(page), page_size: String(pageSize), q, topic, category,
  });
  return request(`/api/v1/admin/dataset-records?${query.toString()}`, accessToken);
}

export function createDatasetRecordApi(accessToken, version, record) {
  return request(
    `/api/v1/admin/dataset-records?version=${encodeURIComponent(version)}`,
    accessToken,
    { method: 'POST', body: JSON.stringify(record) },
  );
}

export function updateDatasetRecordApi(accessToken, version, recordId, record) {
  return request(
    `/api/v1/admin/dataset-records/${encodeURIComponent(version)}/${encodeURIComponent(recordId)}`,
    accessToken,
    { method: 'PUT', body: JSON.stringify(record) },
  );
}

export function deleteDatasetRecordApi(accessToken, version, recordId) {
  return request(
    `/api/v1/admin/dataset-records/${encodeURIComponent(version)}/${encodeURIComponent(recordId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export function importDatasetDocumentsApi(accessToken, version) {
  return request(
    `/api/v1/admin/dataset-documents/import-built?version=${encodeURIComponent(version)}`,
    accessToken,
    { method: 'POST' },
  );
}

export function getDatasetQuotaApi(accessToken, version = 'v4') {
  return request(
    `/api/v1/admin/dataset-quota?version=${encodeURIComponent(version)}`,
    accessToken,
  );
}

export function listDatasetCsvTemplatesApi(accessToken) {
  return request('/api/v1/admin/dataset-csv-templates', accessToken);
}

export async function downloadDatasetCsvTemplateApi(accessToken, name) {
  let response;
  try {
    response = await fetchWithAccessToken(
      `${API_BASE}/api/v1/admin/dataset-csv-templates/${encodeURIComponent(name)}`,
      accessToken,
      { headers: { Accept: 'text/csv, text/markdown' } },
    );
  } catch (error) {
    if (error instanceof TypeError) throw createAIUnreachableError(error);
    throw error;
  }
  if (!response.ok) {
    throw createAIResponseError({ status: response.status });
  }
  return response.blob();
}

export function importDatasetCsvApi(accessToken, { file, source, license, split }) {
  const body = new FormData();
  body.set('file', file);
  body.set('source', source || '');
  body.set('license', license || '');
  body.set('split', split || 'train');
  return request('/api/v1/admin/dataset-csv-import', accessToken, {
    method: 'POST',
    body,
  });
}

export function runAITestCaseApi(accessToken, caseId) {
  return request(
    `/api/v1/admin/ai-tests/${encodeURIComponent(caseId)}/run`,
    accessToken,
    { method: 'POST' },
  );
}

export function listAITTSModelsApi(accessToken) {
  return request('/api/v1/admin/tts-models', accessToken);
}

export function previewAITTSModelApi(accessToken, modelId, voiceId, signal) {
  return requestAudio(
    `/api/v1/admin/tts-models/${encodeURIComponent(modelId)}/preview`,
    accessToken,
    { voice_id: voiceId },
    signal,
  );
}

export function uploadAITTSModelApi(accessToken, model, transferOptions = {}) {
  const body = new FormData();
  body.set('name', model.name);
  body.set('license', model.license);
  body.set('source_uri', model.source_uri);
  body.set('model_file', model.model_file);
  body.set('voices_file', model.voices_file);
  return request('/api/v1/admin/tts-models', accessToken, {
    method: 'POST',
    body,
    ...transferOptions,
  });
}

export function deleteAITTSModelApi(accessToken, modelId) {
  return request(
    `/api/v1/admin/tts-models/${encodeURIComponent(modelId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export function listAITTSVoicesApi(accessToken) {
  return request('/api/v1/admin/tts-voices', accessToken);
}

export function createAITTSVoiceApi(accessToken, modelId, voice) {
  return request(
    `/api/v1/admin/tts-models/${encodeURIComponent(modelId)}/voices`,
    accessToken,
    { method: 'POST', body: JSON.stringify(voice) },
  );
}

export function updateAITTSVoiceApi(accessToken, voiceId, voice) {
  return request(
    `/api/v1/admin/tts-voices/${encodeURIComponent(voiceId)}`,
    accessToken,
    { method: 'PUT', body: JSON.stringify(voice) },
  );
}

export function deleteAITTSVoiceApi(accessToken, voiceId) {
  return request(
    `/api/v1/admin/tts-voices/${encodeURIComponent(voiceId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

// ── Cấu trúc câu (admin + giáo viên) ──
export function listSentencePatternsApi(accessToken, { courseId, lessonId } = {}) {
  const query = new URLSearchParams();
  if (courseId) query.set('course_id', courseId);
  if (lessonId) query.set('lesson_id', lessonId);
  const suffix = query.toString() ? `?${query}` : '';
  return request(`/api/v1/sentence-patterns${suffix}`, accessToken);
}

export function createSentencePatternApi(accessToken, pattern) {
  return request('/api/v1/sentence-patterns', accessToken, {
    method: 'POST',
    body: JSON.stringify(pattern),
  });
}

export function updateSentencePatternApi(accessToken, patternId, pattern) {
  return request(
    `/api/v1/sentence-patterns/${encodeURIComponent(patternId)}`,
    accessToken,
    { method: 'PUT', body: JSON.stringify(pattern) },
  );
}

export function deleteSentencePatternApi(accessToken, patternId) {
  return request(
    `/api/v1/sentence-patterns/${encodeURIComponent(patternId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export function analyzeSentenceApi(accessToken, text, pattern) {
  return request('/api/v1/sentence-patterns/analyze', accessToken, {
    method: 'POST',
    body: JSON.stringify(pattern ? { text, pattern } : { text }),
  });
}

export function exportSentencePatternTrainingApi(accessToken, patternId) {
  return request(
    `/api/v1/sentence-patterns/${encodeURIComponent(patternId)}/training-record`,
    accessToken,
    { method: 'POST' },
  );
}
