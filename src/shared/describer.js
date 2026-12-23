// ImageAccess AI — Escolhe por onde a descrição é feita:
//   'gemini'   : direto com o Gemini, com a chave do usuário (padrão, sem servidor)
//   'servidor' : backend ImageAccess (FastAPI), que guarda a chave do lado do servidor

import { ApiError, askQuestion, describeImage, validateBackendUrl } from './api-client.js';
import { askWithGemini, describeWithGemini } from './gemini-client.js';
import { getGeminiKey, getTestApiBase } from './settings.js';

export async function describe(settings, payload) {
  if (settings.connectionMode === 'servidor') {
    const backend = validateBackendUrl(settings.backendUrl);
    if (!backend.ok) throw new ApiError('NO_SERVICE', backend.reason);
    return describeImage({ ...payload, baseUrl: backend.url, token: settings.clientToken });
  }
  return describeWithGemini({
    ...payload,
    apiKey: await getGeminiKey(),
    model: settings.geminiModel,
    apiBase: await getTestApiBase(),
  });
}

export async function ask(settings, payload) {
  if (settings.connectionMode === 'servidor') {
    const backend = validateBackendUrl(settings.backendUrl);
    if (!backend.ok) throw new ApiError('NO_SERVICE', backend.reason);
    return askQuestion({ ...payload, baseUrl: backend.url, token: settings.clientToken });
  }
  return askWithGemini({
    ...payload,
    apiKey: await getGeminiKey(),
    model: settings.geminiModel,
    apiBase: await getTestApiBase(),
  });
}
