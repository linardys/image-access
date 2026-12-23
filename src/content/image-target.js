/*
 * ImageAccess AI — Identificação da imagem associada ao foco (RF01).
 *
 * Estratégias, em ordem:
 *   1. "foco"     : document.activeElement (inclusive dentro de Shadow DOM).
 *   2. "ponteiro" : elemento mais interno com :hover. Funciona quando o usuário
 *                   leva o mouse até o objeto de navegação do NVDA
 *                   (NVDA+Shift+M no layout laptop / NVDA+Barra do teclado numérico).
 *   3. "selecao"  : nó âncora da seleção do documento, se houver.
 *   4. "destaque" : (opcional) imagem com maior área visível na tela.
 *
 * Para cada âncora, procura candidatos no próprio elemento, nos descendentes e,
 * se necessário, subindo poucos níveis de ancestrais até um "contêiner lógico"
 * (article, li, figure, dialog...). Os candidatos são pontuados pela área
 * efetivamente visível (considerando recortes por overflow), por estarem dentro
 * da âncora e por sobreposição com a âncora. Nunca escolhe "a primeira imagem
 * da página".
 */
(function (root) {
  'use strict';

  const MAX_ANCESTOR_LEVELS = 6;
  const MAX_BG_SCAN = 400;
  const MIN_SIDE = 16; // px CSS
  const SMALL_SIDE = 64;
  const BOUNDARY_SELECTOR =
    'article,[role="article"],li,figure,[role="dialog"],dialog,[role="listitem"],main,[role="main"],body';
  // Regiões da página inteira: uma imagem aqui dentro não tem relação com o foco só por estar perto.
  const PAGE_REGION_SELECTOR =
    'body,main,[role="main"],header,[role="banner"],footer,[role="contentinfo"],nav,[role="navigation"],' +
    'aside,[role="complementary"],[role="feed"],[role="list"],ul,ol';
  // Grupos que reúnem um conteúdo só, como uma publicação ou um cartão.
  const GROUP_SELECTOR = 'article,[role="article"],li,[role="listitem"],figure,[role="dialog"],dialog';
  const CONTROL_SELECTOR = 'a,button,[role="button"],[role="link"],[role="img"],figure';
  const MIN_OVERLAP = 0.5;
  const IMAGE_SELECTOR = 'img,svg,[role="img"],input[type="image"],canvas,picture';

  // ---------- utilidades puras (testáveis em Node) ----------

  /** Extrai a primeira URL de um valor CSS background-image. */
  function parseCssUrl(value) {
    if (!value || value === 'none') return null;
    const m = /url\(\s*(['"]?)(.*?)\1\s*\)/i.exec(value);
    if (!m || !m[2]) return null;
    return m[2];
  }

  /** Interseção de dois retângulos {left, top, right, bottom}. */
  function intersect(a, b) {
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    const right = Math.min(a.right, b.right);
    const bottom = Math.min(a.bottom, b.bottom);
    if (right <= left || bottom <= top) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function area(r) {
    return r ? Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top) : 0;
  }

  /**
   * Pontuação de um candidato. Função pura para facilitar testes.
   * @param {{visibleArea:number, width:number, height:number, insideAnchor:boolean,
   *          overlapAnchor:number, decorative:boolean, isAnchor:boolean}} c
   */
  function scoreCandidate(c) {
    if (!c.visibleArea || c.width < MIN_SIDE || c.height < MIN_SIDE) return 0;
    let s = c.visibleArea;
    if (c.isAnchor) s *= 10;
    else if (c.insideAnchor) s *= 3;
    if (c.overlapAnchor > 0) s *= 1 + Math.min(1, c.overlapAnchor);
    if (Math.min(c.width, c.height) < SMALL_SIDE && !c.isAnchor && !c.insideAnchor) s *= 0.2;
    if (c.decorative) s *= 0.5;
    return s;
  }

  // ---------- funções de DOM ----------

  function deepActiveElement(doc) {
    let el = doc.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === doc.body || el === doc.documentElement) return null;
    // Campos de edição focados não indicam interesse em imagem.
    if (/^(input|textarea|select)$/i.test(el.tagName) && !/^image$/i.test(el.getAttribute('type') || '')) return null;
    if (el.isContentEditable) return null;
    return el;
  }

  function deepestHovered(doc) {
    const list = doc.querySelectorAll(':hover');
    const el = list.length ? list[list.length - 1] : null;
    if (!el || el === doc.body || el === doc.documentElement) return null;
    return el;
  }

  function selectionElement(doc) {
    const sel = doc.getSelection && doc.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode) return null;
    const node = sel.anchorNode;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || el === doc.body || el === doc.documentElement) return null;
    return el;
  }

  function backgroundUrl(el) {
    const view = el.ownerDocument.defaultView;
    const v = view.getComputedStyle(el).backgroundImage;
    return parseCssUrl(v);
  }

  /** Normaliza o elemento para o "elemento imagem" real. */
  function toImageElement(el) {
    if (!el || el.nodeType !== 1) return null;
    const tag = el.tagName.toLowerCase();
    if (tag === 'picture') return el.querySelector('img');
    if (tag === 'img' || tag === 'canvas') return el;
    if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'image') return el;
    if (tag === 'svg') {
      // Usa o <svg> mais externo.
      let top = el;
      while (top.parentElement && top.parentElement.closest('svg')) top = top.parentElement.closest('svg');
      return top;
    }
    if (el.getAttribute('role') === 'img') {
      const inner = el.querySelector('img');
      return inner || el;
    }
    if (el.ownerDocument.defaultView && backgroundUrl(el)) return el;
    return null;
  }

  function isHiddenByStyle(el) {
    const view = el.ownerDocument.defaultView;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = view.getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
      if (parseFloat(cs.opacity) === 0) return true;
    }
    return false;
  }

  /** Retângulo visível, considerando a viewport e ancestrais com overflow recortado. */
  function visibleRect(el) {
    const doc = el.ownerDocument;
    const view = doc.defaultView;
    const r = el.getBoundingClientRect();
    let rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    rect = intersect(rect, { left: 0, top: 0, right: view.innerWidth, bottom: view.innerHeight });
    if (!rect) return null;
    for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
      const cs = view.getComputedStyle(p);
      if (/(hidden|clip|auto|scroll)/.test(cs.overflow + cs.overflowX + cs.overflowY)) {
        const pr = p.getBoundingClientRect();
        rect = intersect(rect, { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom });
        if (!rect) return null;
      }
    }
    return rect;
  }

  function isDecorative(el) {
    const role = (el.getAttribute('role') || '').toLowerCase();
    if (role === 'presentation' || role === 'none') return true;
    if (el.closest('[aria-hidden="true"]')) return true;
    if (el.tagName.toLowerCase() === 'img' && el.hasAttribute('alt') && el.getAttribute('alt').trim() === '' &&
        !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) return true;
    return false;
  }

  function collectCandidates(container) {
    const set = new Set();
    const self = toImageElement(container);
    if (self) set.add(self);
    container.querySelectorAll(IMAGE_SELECTOR).forEach((n) => {
      const img = toImageElement(n);
      if (img) set.add(img);
    });
    // background-image: varredura limitada para não pesar em páginas grandes.
    const all = container.getElementsByTagName('*');
    const limit = Math.min(all.length, MAX_BG_SCAN);
    for (let i = 0; i < limit; i++) {
      const n = all[i];
      if (set.has(n) || n.closest('svg')) continue;
      if (backgroundUrl(n)) set.add(n);
    }
    return Array.from(set);
  }

  function evaluate(candidates, anchor) {
    const anchorRect = anchor ? anchor.getBoundingClientRect() : null;
    const anchorArea = anchorRect ? anchorRect.width * anchorRect.height : 0;
    let best = null;
    for (const el of candidates) {
      if (isHiddenByStyle(el)) continue;
      const vr = visibleRect(el);
      const br = el.getBoundingClientRect();
      let overlap = 0;
      if (anchorRect && anchorArea > 0) {
        const ov = intersect(
          { left: br.left, top: br.top, right: br.right, bottom: br.bottom },
          { left: anchorRect.left, top: anchorRect.top, right: anchorRect.right, bottom: anchorRect.bottom }
        );
        overlap = ov ? area(ov) / Math.min(anchorArea, br.width * br.height || 1) : 0;
      }
      const c = {
        visibleArea: area(vr),
        width: br.width,
        height: br.height,
        isAnchor: el === anchor,
        insideAnchor: anchor ? anchor.contains(el) && el !== anchor : false,
        overlapAnchor: overlap,
        decorative: isDecorative(el),
      };
      const score = scoreCandidate(c);
      if (score > 0 && (!best || score > best.score)) {
        const wraps = Boolean(anchor && el !== anchor && el.contains(anchor)); // fundo atrás da âncora
        const coverage = anchorArea ? (overlap * Math.min(anchorArea, br.width * br.height || 1)) / anchorArea : 0;
        best = { element: el, score, overlap: wraps ? 0 : overlap, coverage: wraps ? 0 : coverage };
      }
    }
    return best;
  }

  /**
   * Procura a imagem associada a uma âncora (foco, hover, seleção).
   * relation: 'direta'  = é a âncora, está dentro do link/botão ou sobreposta a ele;
   *           'grupo'   = está na mesma publicação, item de lista ou diálogo;
   *           'proxima' = só está perto, em um bloco sem significado definido.
   * Nunca associa imagens de regiões da página inteira (main, body, nav...).
   */
  function findFromAnchor(anchor) {
    if (!anchor) return null;
    let container = anchor;
    for (let level = 0; level <= MAX_ANCESTOR_LEVELS && container; level++) {
      const best = evaluate(collectCandidates(container), anchor);
      const direct = best && (
        best.element === anchor ||
        (level === 0 && (container.matches(CONTROL_SELECTOR) || best.coverage >= MIN_OVERLAP)) ||
        (level > 0 && best.overlap >= MIN_OVERLAP) ||
        (level > 0 && container.matches('figure'))
      );
      if (direct) return { element: best.element, relation: 'direta' };
      if (container.matches(PAGE_REGION_SELECTOR)) return null;
      if (best) return { element: best.element, relation: container.matches(GROUP_SELECTOR) ? 'grupo' : 'proxima' };
      if (container.matches(BOUNDARY_SELECTOR)) return null;
      container = container.parentElement;
    }
    return null;
  }

  function findMostProminent(doc) {
    const best = evaluate(collectCandidates(doc.body), null);
    return best ? best.element : null;
  }

  /**
   * @param {Document} doc
   * @param {{allowProminentFallback?: boolean}} [opts]
   * @returns {{element: Element|null, method: string|null, anchorInIframe: boolean}}
   */
  function findTarget(doc, opts) {
    const options = Object.assign({ allowProminentFallback: true }, opts || {});
    const focused = deepActiveElement(doc);
    const anchorInIframe = Boolean(focused && /^(iframe|frame)$/i.test(focused.tagName));
    const strategies = [
      ['foco', () => focused],
      ['ponteiro', () => deepestHovered(doc)],
      ['selecao', () => selectionElement(doc)],
    ];
    const found = [];
    for (const [method, getAnchor] of strategies) {
      const anchor = getAnchor();
      if (!anchor || /^(iframe|frame)$/i.test(anchor.tagName)) continue;
      const hit = findFromAnchor(anchor);
      if (hit) found.push({ method, ...hit });
    }
    // Uma associação direta vale mais que uma aproximada, mesmo vinda de uma estratégia posterior.
    // Por isso, levar o mouse até a imagem com o NVDA funciona com o foco parado em outro link.
    const hit =
      found.find((h) => h.relation === 'direta') ||
      found.find((h) => h.relation === 'grupo') ||
      (options.allowProminentFallback && found.find((h) => h.relation === 'proxima'));
    if (hit) return { element: hit.element, method: hit.method, relation: hit.relation, anchorInIframe };
    if (options.allowProminentFallback) {
      const el = findMostProminent(doc);
      if (el) return { element: el, method: 'destaque', relation: null, anchorInIframe };
    }
    return { element: null, method: null, relation: null, anchorInIframe };
  }

  // ---------- metadados da imagem ----------

  function textOfIds(doc, ids) {
    return ids
      .split(/\s+/)
      .map((id) => doc.getElementById(id))
      .filter(Boolean)
      .map((n) => n.textContent)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Nome acessível simplificado (null = nenhum nome fornecido). */
  function accessibleName(el) {
    const doc = el.ownerDocument;
    const labelledby = el.getAttribute('aria-labelledby');
    if (labelledby) {
      const t = textOfIds(doc, labelledby);
      if (t) return t;
    }
    const aria = el.getAttribute('aria-label');
    if (aria && aria.trim()) return aria.trim();
    const tag = el.tagName.toLowerCase();
    if ((tag === 'img' || tag === 'input') && el.hasAttribute('alt')) return el.getAttribute('alt');
    if (tag === 'svg') {
      const title = el.querySelector(':scope > title');
      if (title && title.textContent.trim()) return title.textContent.trim();
    }
    const title = el.getAttribute('title');
    if (title && title.trim()) return title.trim();
    return null;
  }

  function kindOf(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'img') return 'img';
    if (tag === 'svg') return 'svg';
    if (tag === 'canvas') return 'canvas';
    if (tag === 'input') return 'input-image';
    if (el.getAttribute('role') === 'img') return 'role-img';
    return 'css-background';
  }

  function sourceUrl(el) {
    const kind = kindOf(el);
    if (kind === 'img') {
      const lazy = el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || el.getAttribute('data-original');
      const src = el.currentSrc || el.src || '';
      if ((!src || src.startsWith('data:image/gif') || el.naturalWidth <= 1) && lazy) {
        return new URL(lazy, el.baseURI).href;
      }
      return src || null;
    }
    if (kind === 'input-image') return el.src || null;
    if (kind === 'css-background' || kind === 'role-img') {
      const u = backgroundUrl(el);
      return u ? new URL(u, el.baseURI).href : null;
    }
    return null; // svg e canvas: captura por recorte de tela
  }

  function interactiveContainer(el) {
    const c = el.closest('a[href],button,[role="button"],[role="link"]');
    if (!c) return null;
    const tag = c.tagName.toLowerCase();
    const role = c.getAttribute('role');
    return { type: tag === 'a' || role === 'link' ? 'link' : 'botao', label: truncate(c.getAttribute('aria-label') || c.textContent, 150) };
  }

  function truncate(s, n) {
    s = (s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  /** Contexto textual próximo (para o modo contextual — RF05). Coleta mínima e truncada. */
  function nearbyContext(el) {
    const fig = el.closest('figure');
    const caption = fig && fig.querySelector('figcaption') ? fig.querySelector('figcaption').textContent : '';
    const post = el.closest('article,[role="article"]');
    return {
      caption: truncate(caption, 300),
      postText: post ? truncate(post.innerText || post.textContent, 600) : '',
    };
  }

  function describeElement(el) {
    const rect = el.getBoundingClientRect();
    const name = accessibleName(el);
    return {
      kind: kindOf(el),
      tag: el.tagName.toLowerCase(),
      src: sourceUrl(el),
      accessibleName: name,
      decorative: isDecorative(el),
      container: interactiveContainer(el),
      naturalWidth: el.naturalWidth || null,
      naturalHeight: el.naturalHeight || null,
      rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      context: nearbyContext(el),
    };
  }

  const api = {
    // puras
    parseCssUrl, intersect, area, scoreCandidate,
    // DOM
    findTarget, findFromAnchor, findMostProminent, visibleRect, describeElement,
    accessibleName, isDecorative, toImageElement, deepActiveElement, deepestHovered,
  };
  root.ImageAccess = root.ImageAccess || {};
  root.ImageAccess.imageTarget = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
