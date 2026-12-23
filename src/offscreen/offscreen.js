// ImageAccess AI — Página invisível que roda a IA local para o service worker e a janela de perguntas.
import { askLocal, describeLocal, localStatus } from '../shared/local-ai.js';

const TIMEOUT_MS = 80000;
const IDLE_CLOSE_MS = 5 * 60 * 1000; // libera a memória do modelo quando não está em uso

let active = 0;
let idleTimer = null;

async function handle({ action, payload }) {
  const status = await localStatus(payload.language);
  if (status === 'incompativel') return { ok: false, code: 'LOCAL_UNSUPPORTED' };
  if (status === 'baixar') return { ok: false, code: 'LOCAL_NOT_READY' };
  const ctrl = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(new DOMException('Tempo esgotado', 'TimeoutError'));
    }, TIMEOUT_MS);
  });
  try {
    const run = action === 'ask' ? askLocal : describeLocal;
    const text = await Promise.race([run({ ...payload, signal: ctrl.signal }), timeout]);
    return text ? { ok: true, text } : { ok: false, code: 'INVALID_RESPONSE' };
  } catch (e) {
    return { ok: false, code: e.name === 'TimeoutError' ? 'TIMEOUT' : 'LOCAL_FAILED', detail: `${e.name}: ${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'IA_LOCAL') return false;
  active++;
  clearTimeout(idleTimer);
  handle(msg)
    .catch((e) => ({ ok: false, code: 'LOCAL_FAILED', detail: String(e && e.message) }))
    .then((r) => {
      sendResponse(r);
      if (--active === 0) idleTimer = setTimeout(() => window.close(), IDLE_CLOSE_MS);
    });
  return true; // resposta assíncrona
});
