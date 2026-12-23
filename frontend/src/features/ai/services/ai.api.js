import { xhrRequestWithProgress } from '../../../services/api/xhrRequest';
import {
  createAIInvalidResponseError,
  createAIResponseError,
  createAIUnreachableError,
} from './aiErrors';

const API_BASE = (
  import.meta.env.VITE_AI_API_BASE_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '');

async function request(path, options = {}, accessToken) {
  if (accessToken !== undefined && !accessToken) {
    throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');
  }

  let response;
  try {
    const requestOptions = {
      ...options,
      headers: {
        ...options.headers,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    };
    response = options.onUploadProgress
      ? await xhrRequestWithProgress(`${API_BASE}${path}`, requestOptions)
      : await fetch(`${API_BASE}${path}`, requestOptions);
  } catch (error) {
    if (error instanceof TypeError) {
      throw createAIUnreachableError(error);
    }
    throw error;
  }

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

// Luyện đặt câu: câu tiếng Việt -> câu tiếng Trung + ngữ pháp; câu tiếng Trung -> kiểm tra, sửa lỗi.
export function practiceSentence(text, accessToken) {
  return request('/api/v1/sentence-practice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  }, accessToken);
}

export function createConversation(
  { mode, scenario, title, displayName },
  accessToken,
) {
  return request('/api/v1/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode,
      scenario,
      title,
      display_name: displayName,
    }),
  }, accessToken);
}

export function getAIUserPreferences(accessToken) {
  return request('/api/v1/conversations/preferences', {}, accessToken);
}

export function updateAIUserPreferences(accessToken, preferences) {
  return request('/api/v1/conversations/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preferences),
  }, accessToken);
}

export function listConversations(
  accessToken,
  { limit = 100, offset = 0 } = {},
) {
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  return request(
    `/api/v1/conversations?${query.toString()}`,
    {},
    accessToken,
  );
}

export function getConversation(accessToken, conversationId) {
  return request(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
    {},
    accessToken,
  );
}

export function warmupAIModel(accessToken) {
  return request('/api/health/warmup', { method: 'POST' }, accessToken);
}

export function warmupSpeechRecognition(accessToken) {
  return request(
    '/api/health/warmup/speech',
    { method: 'POST' },
    accessToken,
  );
}

export function listTTSVoices() {
  return request('/api/v1/tts/voices');
}

export async function synthesizeSpeech(text, voiceId, signal) {
  let response;
  try {
    response = await fetch(`${API_BASE}/api/v1/tts/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice_id: voiceId }),
      signal,
    });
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

export function startConversation(conversationId, accessToken) {
  return request(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/start`,
    { method: 'POST' },
    accessToken,
  );
}

export function sendConversationTurn(conversationId, content, accessToken) {
  return request(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/turns`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, task_type: 'conversation' }),
    },
    accessToken,
  );
}

async function streamTurnRequest(path, options, accessToken, handlers = {}) {
  if (accessToken !== undefined && !accessToken) {
    throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');
  }
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(options.headers || {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw createAIUnreachableError(error);
    }
    throw error;
  }
  if (!response.ok) {
    const responseText = await response.text();
    let payload = null;
    try { payload = JSON.parse(responseText); } catch { payload = null; }
    throw createAIResponseError({ status: response.status, detail: payload?.detail });
  }
  if (!response.body) throw createAIInvalidResponseError('AI service returned an empty response');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let donePayload = null;
  const handleBlock = (block) => {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue;
      let data;
      try { data = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (data.type === 'delta') handlers.onDelta?.(data.text || '');
      // Gợi ý cách nói bằng tiếng Trung khi người học gõ tiếng Việt lúc đóng vai.
      if (data.type === 'suggestion' && data.suggestion) handlers.onSuggestion?.(data.suggestion);
      if (data.type === 'error') throw createAIResponseError({ detail: data.detail });
      if (data.type === 'done') donePayload = data;
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';
    for (const block of blocks) handleBlock(block);
  }
  if (buffer.trim()) handleBlock(buffer);
  if (!donePayload) throw createAIInvalidResponseError('AI service returned an incomplete stream');
  return donePayload;
}

export function sendConversationTurnStream(conversationId, content, accessToken, handlers = {}) {
  return streamTurnRequest(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/turns/stream`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, task_type: 'conversation' }),
    },
    accessToken,
    handlers,
  );
}

export function sendVoiceTurnStream(conversationId, audio, accessToken, handlers = {}) {
  return streamTurnRequest(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/voice-turn/stream`,
    {
      method: 'POST',
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      body: audio,
    },
    accessToken,
    handlers,
  );
}

export function sendVoiceTurn(conversationId, audio, accessToken, transferOptions = {}) {
  return request(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/voice-turn`,
    {
      method: 'POST',
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      body: audio,
      ...transferOptions,
    },
    accessToken,
  );
}
