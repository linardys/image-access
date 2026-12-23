// ImageAccess AI — Configurações persistidas em chrome.storage.sync.

// Versão 3: a imagem passa a ir direto ao Google (Gemini) com a chave do usuário;
// o termo mudou, então quem aceitou versões anteriores precisa aceitar de novo.
// Só vale para os modos 'gemini' e 'servidor': no modo 'local' a imagem não sai do computador.
export const CONSENT_VERSION = 3;

export const GEMINI_MODELS = Object.freeze([
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite: mais rápido (recomendado)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash: descrições mais completas, mais lento' },
]);

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  consentVersion: 0, // 0 = termo ainda não aceito
  allowProminentFallback: true,
  verbosity: 'completo', // 'completo' | 'curto'
  connectionMode: 'local', // 'local' (IA do Chrome) | 'gemini' (chave do usuário) | 'servidor' (backend ImageAccess)
  geminiModel: 'gemini-3.5-flash-lite',
  backendUrl: 'http://localhost:8000', // usado só no modo 'servidor'; vazio = só diagnóstico
  clientToken: '',
  descriptionLevel: 'resumido', // 'resumido' | 'detalhado' | 'contextual'
  language: 'pt-BR',
  historyEnabled: false,
});

export const HISTORY_LIMIT = 100;

export async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(partial) {
  await chrome.storage.sync.set(partial);
}

export function hasConsent(settings) {
  return settings.consentVersion >= CONSENT_VERSION;
}

/** RF07 — histórico local opcional. Nunca guarda imagens. */
export async function addHistory(entry) {
  const { history = [] } = await chrome.storage.local.get('history');
  history.unshift({
    description: String(entry.description || '').slice(0, 3000),
    status: entry.status,
    mode: entry.mode,
    host: entry.host,
    at: new Date().toISOString(),
  });
  await chrome.storage.local.set({ history: history.slice(0, HISTORY_LIMIT) });
}

export async function getHistory() {
  const { history = [] } = await chrome.storage.local.get('history');
  return history;
}

export async function clearHistory() {
  await chrome.storage.local.remove('history');
}

// A chave do Gemini fica só neste computador (storage.local), não é sincronizada com a conta do Google.
export async function getGeminiKey() {
  const { geminiApiKey = '' } = await chrome.storage.local.get('geminiApiKey');
  return geminiApiKey;
}

export async function setGeminiKey(key) {
  const k = String(key || '').trim();
  if (k) await chrome.storage.local.set({ geminiApiKey: k });
  else await chrome.storage.local.remove('geminiApiKey');
}

/** Quem já usava o Gemini antes da versão 0.7.0 continua nele, em vez de mudar de modo sem saber. */
export async function keepGeminiForExistingUsers() {
  const { connectionMode } = await chrome.storage.sync.get('connectionMode');
  if (!connectionMode && (await getGeminiKey())) await saveSettings({ connectionMode: 'gemini' });
}

// Somente para os testes automatizados: aponta para um Gemini falso. Não há opção na interface.
export async function getTestApiBase() {
  return undefined;
}
