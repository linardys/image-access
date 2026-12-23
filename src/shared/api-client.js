// ImageAccess AI — Cliente do backend (contrato da seção 5.2 de docs/ARQUITETURA.md).
// Usado pelo service worker (descrição) e pela janela de perguntas (RF08).

export const DESCRIBE_TIMEOUT_MS = 45000;
export const HEALTH_TIMEOUT_MS = 8000;
export const CLIENT = { name: 'imageaccess-chrome', version: '0.7.0' };

export class ApiError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/** Aceita https:// em qualquer host e http:// apenas em localhost (desenvolvimento). Função pura. */
export function validateBackendUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || '').trim());
  } catch {
    return { ok: false, reason: 'Endereço inválido.' };
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol === 'https:' || (u.protocol === 'http:' && local)) {
    return { ok: true, url: u.origin + u.pathname.replace(/\/+$/, '') };
  }
  return { ok: false, reason: 'Use HTTPS. HTTP só é aceito para localhost.' };
}

/** Separa "data:image/jpeg;base64,XXXX" em {mime, base64}. Função pura. */
export function splitDataUrl(dataUrl) {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl || '');
  if (!m) throw new ApiError('CAPTURE_FAILED', 'Imagem capturada inválida');
  return { mime: m[1], base64: m[2] };
}

/** Converte uma resposta HTTP de erro em código da seção 8. Função pura. */
export function errorCodeFromHttp(status, body) {
  const code = body && body.error && body.error.code;
  if (code === 'UNAUTHORIZED' || status === 401) return 'UNAUTHORIZED';
  if (code === 'RATE_LIMITED' || status === 429) return 'RATE_LIMITED';
  if (code === 'TIMEOUT' || status === 504) return 'TIMEOUT';
  if (code === 'INVALID_RESPONSE' || status === 502) return 'INVALID_RESPONSE';
  if (code === 'NO_VISUAL_CONTENT') return 'NO_VISUAL_CONTENT';
  if (code === 'IMAGE_INVALID' || status === 400 || status === 413 || status === 422) return 'CAPTURE_FAILED';
  return 'AI_UNAVAILABLE';
}

async function request(baseUrl, path, { method = 'GET', token, body, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers['X-ImageAccess-Token'] = token;
  let res;
  let text;
  try {
    res = await fetch(baseUrl + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
    text = await res.text(); // dentro do limite de tempo: a resposta pode parar no meio
  } catch (e) {
    throw new ApiError(e && e.name === 'AbortError' ? 'TIMEOUT' : 'CONNECTION_FAILED', String(e && e.message));
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    if (res.ok) throw new ApiError('INVALID_RESPONSE', 'Resposta não é JSON');
  }
  if (!res.ok) throw new ApiError(errorCodeFromHttp(res.status, data), `HTTP ${res.status}`);
  return data;
}

export async function describeImage({ baseUrl, token, dataUrl, width, height, mode, language, context }) {
  const image = { ...splitDataUrl(dataUrl), width, height };
  const data = await request(baseUrl, '/v1/describe', {
    method: 'POST',
    token,
    timeoutMs: DESCRIBE_TIMEOUT_MS,
    body: { image, mode, language, context: mode === 'contextual' ? context || {} : {}, client: CLIENT },
  });
  if (!data || typeof data.description !== 'string') throw new ApiError('INVALID_RESPONSE', 'Sem descrição');
  return data;
}

export async function askQuestion({ baseUrl, token, dataUrl, question, previousDescription, language }) {
  const data = await request(baseUrl, '/v1/ask', {
    method: 'POST',
    token,
    timeoutMs: DESCRIBE_TIMEOUT_MS,
    body: {
      image: splitDataUrl(dataUrl),
      question,
      previous_description: previousDescription || null,
      language,
    },
  });
  if (!data || typeof data.answer !== 'string' || !data.answer.trim()) throw new ApiError('INVALID_RESPONSE', 'Sem resposta');
  return data;
}

export async function checkHealth({ baseUrl, token }) {
  return request(baseUrl, '/v1/health', { token, timeoutMs: HEALTH_TIMEOUT_MS });
}
