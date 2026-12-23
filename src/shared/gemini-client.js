// ImageAccess AI — Conexão direta com o Gemini (Google), usando a chave do próprio usuário.
// Sem servidor intermediário: a extensão chama a API REST models.generateContent.
// A chave fica em chrome.storage.local (só neste computador) e vai no cabeçalho x-goog-api-key.

import { ApiError } from './api-client.js';
import {
  ANSWER_SCHEMA, DESCRIPTION_SCHEMA, SYSTEM_PROMPT, buildAskText, buildDescribeText, cleanText,
} from './prompts.js';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_TIMEOUT_MS = 30000;
const MAX_OUTPUT_TOKENS = 4096;

/** Corpo da requisição generateContent. Função pura. */
export function buildGeminiBody({ text, mime, base64, schema }) {
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: base64 } }, { text }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      temperature: 0.2,
    },
  };
}

/** Converte um erro HTTP do Gemini em código da seção 8. Função pura. */
export function errorCodeFromGemini(status, body) {
  const err = (body && body.error) || {};
  const name = String(err.status || '');
  const msg = String(err.message || '');
  if (status === 429 || name === 'RESOURCE_EXHAUSTED') return 'RATE_LIMITED';
  if (status === 401 || status === 403 || /api key|API_KEY/i.test(msg) || JSON.stringify(body || '').includes('API_KEY')) {
    return 'INVALID_KEY';
  }
  if (status === 404) return 'INVALID_MODEL';
  if (status === 400) return 'CAPTURE_FAILED';
  if (status === 504 || name === 'DEADLINE_EXCEEDED') return 'TIMEOUT';
  return 'AI_UNAVAILABLE';
}

/** Extrai o objeto JSON da resposta do Gemini. Função pura; lança ApiError. */
export function extractGeminiJson(response) {
  const block = response && response.promptFeedback && response.promptFeedback.blockReason;
  if (block) throw new ApiError('INVALID_RESPONSE', `Bloqueado (${block})`);
  const cand = response && response.candidates && response.candidates[0];
  if (!cand) throw new ApiError('INVALID_RESPONSE', 'Sem candidatos');
  const parts = (cand.content && cand.content.parts) || [];
  const text = parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
  if (!text.trim()) throw new ApiError('INVALID_RESPONSE', `Resposta vazia (${cand.finishReason})`);
  try {
    return JSON.parse(text);
  } catch {
    const s = text.indexOf('{');
    const e = text.lastIndexOf('}');
    if (s >= 0 && e > s) {
      try {
        return JSON.parse(text.slice(s, e + 1));
      } catch {
        /* cai no erro abaixo */
      }
    }
    throw new ApiError('INVALID_RESPONSE', `JSON inválido (${cand.finishReason})`);
  }
}

/** Converte o objeto do modelo (campos em português) no formato usado pela extensão. Função pura. */
export function toDescriptionResult(data, mode) {
  const description = cleanText(data.descricao);
  const noContent = Boolean(data.sem_conteudo_relevante);
  if (!description && !noContent) throw new ApiError('INVALID_RESPONSE', 'Descrição vazia');
  return {
    description,
    observed: cleanText(data.observado),
    from_context: mode === 'contextual' ? cleanText(data.do_contexto) : '',
    text_in_image: cleanText(data.texto_na_imagem, 1000),
    uncertainty: cleanText(data.incerteza, 500),
    no_relevant_content: noContent,
  };
}

async function geminiFetch(url, { apiKey, method = 'GET', body, timeoutMs = GEMINI_TIMEOUT_MS }) {
  if (!apiKey) throw new ApiError('NO_API_KEY', 'Sem chave');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  let text;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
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
  if (!res.ok) throw new ApiError(errorCodeFromGemini(res.status, data), `HTTP ${res.status}`);
  return data;
}

function generateUrl(base, model) {
  return `${base}/models/${encodeURIComponent(model)}:generateContent`;
}

export async function describeWithGemini({ apiKey, model, apiBase, dataUrl, mode, language, context }) {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl || '');
  if (!m) throw new ApiError('CAPTURE_FAILED', 'Imagem inválida');
  const data = await geminiFetch(generateUrl(apiBase || GEMINI_API_BASE, model), {
    apiKey,
    method: 'POST',
    body: buildGeminiBody({
      text: buildDescribeText(mode, language, context),
      mime: m[1],
      base64: m[2],
      schema: DESCRIPTION_SCHEMA,
    }),
  });
  return { ...toDescriptionResult(extractGeminiJson(data), mode), provider: 'google', model };
}

export async function askWithGemini({ apiKey, model, apiBase, dataUrl, question, previousDescription, language }) {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl || '');
  if (!m) throw new ApiError('CAPTURE_FAILED', 'Imagem inválida');
  const data = await geminiFetch(generateUrl(apiBase || GEMINI_API_BASE, model), {
    apiKey,
    method: 'POST',
    body: buildGeminiBody({
      text: buildAskText(question, previousDescription, language),
      mime: m[1],
      base64: m[2],
      schema: ANSWER_SCHEMA,
    }),
  });
  const answer = cleanText(extractGeminiJson(data).resposta);
  if (!answer) throw new ApiError('INVALID_RESPONSE', 'Resposta vazia');
  return { answer, provider: 'google', model };
}

/** Testa a chave e o modelo sem gerar conteúdo (consulta os dados do modelo). */
export async function testGeminiKey({ apiKey, model, apiBase }) {
  const base = apiBase || GEMINI_API_BASE;
  await geminiFetch(`${base}/models/${encodeURIComponent(model)}`, { apiKey, timeoutMs: 10000 });
  return { ok: true, model };
}
