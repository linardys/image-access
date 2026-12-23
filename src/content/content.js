/*
 * ImageAccess AI — Content script principal.
 *
 * Injetado sob demanda (chrome.scripting + activeTab) somente quando o usuário
 * aciona o atalho. Não há content script permanente em todas as páginas.
 * Depende de alt-quality.js, image-target.js e announcer.js, injetados antes.
 */
(function (root) {
  'use strict';
  const IA = root.ImageAccess;
  if (!IA || IA.contentReady) return; // evita registro duplo em reinjeções
  IA.contentReady = true;

  let currentTarget = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  function rectArea(r) {
    return r ? r.width * r.height : 0;
  }

  async function ensureVisible(el) {
    const full = el.getBoundingClientRect();
    const vis = IA.imageTarget.visibleRect(el);
    if (rectArea(full) > 0 && rectArea(vis) / rectArea(full) >= 0.6) {
      // Mesmo sem rolar, espera a tela ser redesenhada: uma rolagem recente (foco, NVDA)
      // pode ainda não estar na imagem que captureVisibleTab vai copiar.
      await nextFrame();
      await sleep(60);
      return;
    }
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    await nextFrame();
    await sleep(150);
  }

  /** Resolve true só se a imagem realmente carregou (evita descrever o ícone de imagem quebrada). */
  async function waitForLoad(img, timeoutMs) {
    if (img.tagName.toLowerCase() !== 'img') return true;
    if (await loadEvent(img, timeoutMs)) return true;
    if (!img.complete || img.naturalWidth !== 0) return false;
    // SVG sem dimensões próprias também informa largura 0; decode() só falha se estiver quebrada.
    return img.decode().then(() => true, () => false);
  }

  function loadEvent(img, timeoutMs) {
    if (img.complete && img.naturalWidth > 1) return Promise.resolve(true);
    // Já terminou e falhou: nenhum evento novo vai chegar.
    if (img.complete && img.currentSrc && img.naturalWidth === 0) return Promise.resolve(false);
    if (img.loading === 'lazy') img.loading = 'eager';
    return new Promise((resolve) => {
      const done = (ok) => {
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', onErr);
        clearTimeout(t);
        resolve(ok);
      };
      const onLoad = () => done(img.naturalWidth > 1);
      const onErr = () => done(false);
      const t = setTimeout(() => done(img.naturalWidth > 1), timeoutMs);
      img.addEventListener('load', onLoad);
      img.addEventListener('error', onErr);
    });
  }

  function tryCanvasData(el) {
    if (el.tagName.toLowerCase() !== 'canvas') return null;
    try {
      return el.toDataURL('image/png');
    } catch {
      return null; // canvas contaminado por conteúdo de outra origem
    }
  }

  async function locate(options) {
    const found = IA.imageTarget.findTarget(document, options);
    if (!found.element) {
      return { ok: false, error: found.anchorInIframe ? 'IMAGE_IN_FRAME' : 'NO_IMAGE' };
    }
    const el = found.element;
    currentTarget = el;
    // Feedback imediato: o usuário nunca fica sem resposta.
    IA.announcer.announce(options.analyzingText, { near: el, lang: options.lang });

    await ensureVisible(el);
    const loaded = await waitForLoad(el, 2500);
    const info = IA.imageTarget.describeElement(el);
    const alt = IA.altQuality.classifyAlt(info.accessibleName, { decorative: info.decorative });
    alt.label = IA.altQuality.altStatusLabel(alt.status);
    const vis = IA.imageTarget.visibleRect(el);
    return {
      ok: true,
      method: found.method,
      relation: found.relation,
      loaded,
      info,
      alt,
      canvasData: tryCanvasData(el),
      cropRect: vis ? { x: vis.left, y: vis.top, width: vis.width, height: vis.height } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
      page: { host: location.host, title: document.title.slice(0, 200), lang: document.documentElement.lang || '' },
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string') return false;
    if (msg.type === 'IA_LOCATE') {
      locate(msg.options || {}).then(sendResponse, (e) =>
        sendResponse({ ok: false, error: 'CAPTURE_FAILED', detail: String(e && e.message) })
      );
      return true; // resposta assíncrona
    }
    if (msg.type === 'IA_ANNOUNCE') {
      const near = currentTarget && currentTarget.isConnected ? currentTarget : null;
      IA.announcer.announce(String(msg.text || ''), { near, lang: msg.lang }).then(() => sendResponse({ ok: true }));
      return true;
    }
    if (msg.type === 'IA_PING') {
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
})(globalThis);
