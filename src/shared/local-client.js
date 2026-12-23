// ImageAccess AI — Ponte entre o service worker / janela de perguntas e a IA local (documento offscreen).
import { ApiError } from './api-client.js';

const OFFSCREEN_URL = 'src/offscreen/offscreen.html';
const TIMEOUT_MS = 90000; // rede de segurança; o offscreen tem o próprio limite, menor
const KEEPALIVE_MS = 20000;

let creating = null;

async function ensureOffscreen() {
  const found = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (found.length) return;
  if (!creating) {
    creating = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_URL,
        reasons: ['BLOBS'],
        justification: 'Descrever a imagem com a IA embutida do Chrome, que não funciona no service worker.',
      })
      .catch((e) => {
        // Outra parte da extensão pode ter criado o documento ao mesmo tempo.
        if (!/single offscreen/i.test(String(e && e.message))) throw e;
      })
      .finally(() => (creating = null));
  }
  await creating;
}

async function callLocal(action, payload) {
  let timer;
  // Chamadas à API do Chrome evitam que o service worker seja encerrado durante a análise.
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), KEEPALIVE_MS);
  try {
    await ensureOffscreen();
    const res = await Promise.race([
      chrome.runtime.sendMessage({ type: 'IA_LOCAL', action, payload }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new ApiError('TIMEOUT', 'IA local não respondeu')), TIMEOUT_MS);
      }),
    ]);
    if (!res || !res.ok) throw new ApiError((res && res.code) || 'LOCAL_FAILED', res && res.detail);
    return res.text;
  } catch (e) {
    throw e instanceof ApiError ? e : new ApiError('LOCAL_FAILED', String(e && e.message));
  } finally {
    clearTimeout(timer);
    clearInterval(keepAlive);
  }
}

export async function describeWithLocal({ dataUrl, mode, language }) {
  const description = await callLocal('describe', { dataUrl, mode, language });
  return { description, uncertainty: '', no_relevant_content: false, provider: 'local' };
}

export async function askWithLocal({ dataUrl, question, language }) {
  return { answer: await callLocal('ask', { dataUrl, question, language }), provider: 'local' };
}
