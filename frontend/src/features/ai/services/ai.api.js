import { xhrRequestWithProgress } from '../../../services/api/xhrRequest';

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
      throw new Error(
        'Không kết nối được AI local. Hãy khởi động FastAPI tại 127.0.0.1:8000.',
      );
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
    throw new Error(
      payload?.detail || `AI service returned HTTP ${response.status}`,
    );
  }
  if (!payload) {
    throw new Error('AI service returned an empty response');
  }
  return payload;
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

export function warmupAIModel() {
  return request('/api/health/warmup', { method: 'POST' });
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
      throw new Error(
        'Không kết nối được AI local. Hãy khởi động FastAPI tại 127.0.0.1:8000.',
      );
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
    throw new Error(
      payload?.detail || `AI service returned HTTP ${response.status}`,
    );
  }

  const audio = await response.blob();
  if (!audio.size || audio.type !== 'audio/wav') {
    throw new Error('AI service returned an invalid speech audio file.');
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
