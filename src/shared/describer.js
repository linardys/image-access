// ImageAccess AI — Escolhe por onde a descrição é feita:
//   'local'    : IA embutida do Chrome, no próprio computador (padrão; nada é enviado)
//   'gemini'   : direto com o Gemini, com a chave do usuário (opcional)
//   'servidor' : backend ImageAccess (FastAPI), que guarda a chave do lado do servidor (opcional)

import { ApiError, askQuestion, describeImage, validateBackendUrl } from './api-client.js';
import { askWithGemini, describeWithGemini } from './gemini-client.js';
import { askWithLocal, describeWithLocal } from './local-client.js';
import { getGeminiKey, getTestApiBase, hasConsent } from './settings.js';

async function route(settings, payload, { local, server, gemini }) {
  if (settings.connectionMode === 'local') return local(payload);
  // Trava única para tudo que sai do computador, inclusive perguntas sobre imagens já capturadas.
  if (!hasConsent(settings)) throw new ApiError('CONSENT_REQUIRED');
  if (settings.connectionMode === 'servidor') {
    const backend = validateBackendUrl(settings.backendUrl);
    if (!backend.ok) throw new ApiError('NO_SERVICE', backend.reason);
    return server({ ...payload, baseUrl: backend.url, token: settings.clientToken });
  }
  return gemini({
    ...payload,
    apiKey: await getGeminiKey(),
    model: settings.geminiModel,
    apiBase: await getTestApiBase(),
  });
}

export function describe(settings, payload) {
  return route(settings, payload, { local: describeWithLocal, server: describeImage, gemini: describeWithGemini });
}

export function ask(settings, payload) {
  return route(settings, payload, { local: askWithLocal, server: askQuestion, gemini: askWithGemini });
}
