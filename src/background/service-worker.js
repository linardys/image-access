// ImageAccess AI — Background service worker (Manifest V3).
//
// Fluxo: atalho -> injeção do content script -> identificação -> captura ->
// IA local do Chrome (padrão), Gemini ou servidor (opcionais) -> anúncio via live region. Também abre a janela de perguntas (RF08).

import { ApiError } from '../shared/api-client.js';
import { describe } from '../shared/describer.js';
import {
  ErrorCode, Speech, buildDescriptionSpeech, buildDiagnosticSpeech, buildPageInfo, buildPageOnlySpeech,
} from '../shared/messages.js';
import { addHistory, getGeminiKey, getSettings, hasConsent, keepGeminiForExistingUsers } from '../shared/settings.js';
import { CaptureError, captureRegion, fetchOriginal, fromDataUrl } from './capture.js';

const CONTENT_FILES = [
  'src/content/alt-quality.js',
  'src/content/image-target.js',
  'src/content/announcer.js',
  'src/content/content.js',
];
const STILL_ANALYZING_MS = 12000;

const busyTabs = new Set();

function log(...args) {
  // Logs sem imagens, URLs completas ou descrições (seção 6).
  console.info('[ImageAccess]', ...args);
}

async function injectContent(tabId) {
  await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: CONTENT_FILES });
}

async function speak(tabId, text, lang = 'pt-BR') {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'IA_ANNOUNCE', text, lang }, { frameId: 0 });
  } catch (e) {
    log('Falha ao anunciar:', e && e.message);
  }
}

function markRestricted(tabId) {
  // Em páginas restritas (chrome://, Web Store) não há como injetar a live region.
  chrome.action.setBadgeText({ tabId, text: '!' });
  chrome.action.setTitle({ tabId, title: `ImageAccess AI: ${Speech.errors.RESTRICTED_PAGE}` });
}

async function captureImage(tab, located) {
  // 1) Pixels disponíveis diretamente (canvas não contaminado ou data: URL).
  if (located.canvasData) return fromDataUrl(located.canvasData, 'canvas');
  const src = located.info.src;
  if (src && src.startsWith('data:image/') && !src.startsWith('data:image/svg')) return fromDataUrl(src, 'original');
  // 2) URL original.
  if (src && /^https?:/i.test(src)) {
    try {
      return await fetchOriginal(src);
    } catch (e) {
      log('Original indisponível, usando recorte de tela:', e.code || e.message);
    }
  }
  // 3) Recorte da área visível. Se a imagem não carregou, o recorte só mostraria o ícone de erro.
  if (located.info.kind === 'img' && !located.loaded) throw new CaptureError(ErrorCode.IMAGE_UNAVAILABLE, 'Não carregou');
  if (!located.cropRect) throw new CaptureError(ErrorCode.CAPTURE_FAILED, 'Sem área visível');
  return captureRegion(tab.windowId, located.cropRect, located.viewport);
}

function pageContext(located) {
  return {
    alt_text: located.info.accessibleName || null,
    alt_status: located.alt.status,
    caption: located.info.context.caption || null,
    post_text: located.info.context.postText || null,
    page_host: located.page.host,
  };
}

async function record(settings, entry) {
  if (!settings.historyEnabled) return;
  try {
    await addHistory(entry);
  } catch (e) {
    log('Falha ao gravar histórico:', e && e.message);
  }
}

async function describeActiveImage(tab) {
  if (!tab || tab.id == null) return;
  const tabId = tab.id;
  chrome.action.setBadgeText({ tabId, text: '' });

  try {
    await injectContent(tabId);
  } catch (e) {
    log('Injeção bloqueada:', e && e.message);
    markRestricted(tabId);
    return;
  }

  const settings = await getSettings();
  if (!settings.enabled) return speak(tabId, Speech.errors.DISABLED);
  const local = settings.connectionMode === 'local';
  if (!local && !hasConsent(settings)) {
    await speak(tabId, Speech.errors.CONSENT_REQUIRED);
    chrome.runtime.openOptionsPage();
    return;
  }
  if (settings.connectionMode === 'gemini' && !(await getGeminiKey())) {
    await speak(tabId, Speech.errors.NO_API_KEY);
    chrome.runtime.openOptionsPage();
    return;
  }
  if (busyTabs.has(tabId)) return speak(tabId, Speech.errors.BUSY);
  busyTabs.add(tabId);
  let stillTimer = null;

  try {
    const located = await chrome.tabs.sendMessage(
      tabId,
      {
        type: 'IA_LOCATE',
        options: {
          allowProminentFallback: settings.allowProminentFallback,
          analyzingText: Speech.analyzing,
          lang: 'pt-BR',
        },
      },
      { frameId: 0 }
    );
    if (!located || !located.ok) {
      const code = (located && located.error) || ErrorCode.CAPTURE_FAILED;
      return speak(tabId, Speech.errors[code] || Speech.errors.CAPTURE_FAILED);
    }

    let capture;
    try {
      capture = await captureImage(tab, located);
    } catch (e) {
      const code = e instanceof CaptureError ? e.code : ErrorCode.CAPTURE_FAILED;
      log('Falha na captura:', code);
      return speak(tabId, buildPageOnlySpeech({ ...located, reason: Speech.errors[code] || Speech.errors.CAPTURE_FAILED }));
    }

    // Guardada apenas em memória (storage.session é apagado ao fechar o navegador).
    const lastCapture = {
      dataUrl: capture.dataUrl,
      width: capture.width,
      height: capture.height,
      bytes: capture.bytes,
      method: capture.method,
      detection: located.method,
      altStatus: located.alt.status,
      host: located.page.host,
      at: new Date().toISOString(),
    };
    await chrome.storage.session.set({ lastCapture, lastDescription: null });
    log('Captura ok:', located.method, capture.method, `${capture.width}x${capture.height}`, `${capture.bytes}B`);

    if (settings.connectionMode === 'servidor' && !settings.backendUrl) {
      // Modo servidor sem endereço: anúncio de diagnóstico (comportamento da Fase 2).
      return speak(tabId, buildDiagnosticSpeech({
        method: located.method, info: located.info, alt: located.alt, capture, verbosity: settings.verbosity,
      }));
    }

    // Nunca deixar o usuário sem retorno em análises demoradas.
    stillTimer = setTimeout(() => speak(tabId, Speech.stillAnalyzing), STILL_ANALYZING_MS);
    let result;
    try {
      result = await describe(settings, {
        dataUrl: capture.dataUrl,
        width: capture.width,
        height: capture.height,
        mode: settings.descriptionLevel,
        language: settings.language,
        context: pageContext(located),
      });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : ErrorCode.AI_UNAVAILABLE;
      log('Falha no serviço de descrição:', code);
      await record(settings, { status: code, mode: settings.descriptionLevel, host: located.page.host });
      const reason = Speech.errors[code] || Speech.errors.AI_UNAVAILABLE;
      return speak(tabId, local ? buildPageOnlySpeech({ ...located, reason }) : reason);
    } finally {
      clearTimeout(stillTimer);
    }

    await chrome.storage.session.set({ lastDescription: result.description });
    await record(settings, {
      description: result.description,
      status: 'ok',
      mode: settings.descriptionLevel,
      host: located.page.host,
    });
    await speak(
      tabId,
      buildDescriptionSpeech({
        result,
        alt: located.alt,
        method: located.method,
        relation: located.relation,
        verbosity: settings.verbosity,
        // A IA local não recebe o texto da página: no modo contextual ele é lido à parte.
        pageInfo: local && settings.descriptionLevel === 'contextual' ? buildPageInfo(located) : '',
      }),
      settings.language
    );
  } catch (e) {
    log('Erro inesperado:', e && e.message);
    await speak(tabId, Speech.errors.CAPTURE_FAILED);
  } finally {
    clearTimeout(stillTimer);
    busyTabs.delete(tabId);
  }
}

/** RF08 — abre a janela de perguntas sobre a última imagem analisada. */
async function openAskWindow(tab) {
  const { lastCapture } = await chrome.storage.session.get('lastCapture');
  if (!lastCapture) {
    if (tab && tab.id != null) {
      try {
        await injectContent(tab.id);
        await speak(tab.id, Speech.errors.NO_PREVIOUS_IMAGE);
      } catch {
        markRestricted(tab.id);
      }
    }
    return;
  }
  await chrome.windows.create({
    url: chrome.runtime.getURL('src/ask/ask.html'),
    type: 'popup',
    width: 560,
    height: 520,
    focused: true,
  });
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  const target = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (command === 'describe-image') describeActiveImage(target);
  else if (command === 'ask-question') openAskWindow(target);
});

chrome.action.onClicked.addListener((tab) => describeActiveImage(tab));


chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
  else if (details.reason === 'update') keepGeminiForExistingUsers();
});
