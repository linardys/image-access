/*
 * ImageAccess AI — Anúncios para o leitor de tela via ARIA Live Region (RF06, Estratégia A).
 *
 * Cuidados para o NVDA + Chrome:
 *  - A região é criada ANTES de receber texto; conteúdo inserido no mesmo
 *    instante em que a região nasce costuma ser ignorado.
 *  - Para repetir uma mensagem idêntica, a região é esvaziada e preenchida de novo.
 *  - Se a imagem está dentro de um diálogo aria-modal (ex.: publicação aberta no
 *    Instagram), a região é colocada DENTRO do diálogo; o Chrome oculta da árvore
 *    de acessibilidade o que está fora de um aria-modal.
 *  - Visualmente oculta, mas não com display:none/visibility:hidden (isso a
 *    removeria da árvore de acessibilidade).
 */
(function (root) {
  'use strict';

  const REGION_ID = 'imageaccess-ai-live-region';
  const CREATE_DELAY_MS = 250;
  const CLEAR_DELAY_MS = 80;

  const HIDDEN_STYLE = [
    'position:absolute', 'width:1px', 'height:1px', 'margin:-1px', 'padding:0',
    'overflow:hidden', 'clip:rect(0 0 0 0)', 'clip-path:inset(50%)', 'white-space:nowrap', 'border:0',
  ].join(';');

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function hostFor(doc, nearElement) {
    const modal = nearElement && nearElement.closest
      ? nearElement.closest('[aria-modal="true"], dialog[open]')
      : null;
    return modal || doc.body || doc.documentElement;
  }

  /**
   * Garante a região de anúncio. Retorna {region, created}.
   */
  function ensureRegion(doc, nearElement, lang) {
    const host = hostFor(doc, nearElement);
    let region = doc.getElementById(REGION_ID);
    let created = false;
    if (region && region.parentElement !== host) {
      region.remove();
      region = null;
    }
    if (!region) {
      region = doc.createElement('div');
      region.id = REGION_ID;
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'true');
      region.setAttribute('data-imageaccess', 'live-region');
      region.setAttribute('style', HIDDEN_STYLE);
      host.appendChild(region);
      created = true;
    }
    region.setAttribute('lang', lang || 'pt-BR');
    return { region, created };
  }

  /**
   * Anuncia uma mensagem. Retorna uma Promise resolvida quando o texto foi inserido.
   * @param {string} message
   * @param {{doc?: Document, near?: Element, lang?: string}} [opts]
   */
  // Cada anúncio recebe um número; um anúncio mais novo cancela os anteriores que ainda
  // estão esperando. Sem isso, um "Analisando imagem" atrasado poderia apagar a descrição.
  let sequence = 0;

  async function announce(message, opts) {
    const o = opts || {};
    const doc = o.doc || root.document;
    const mine = ++sequence;
    const { region, created } = ensureRegion(doc, o.near, o.lang);
    if (created) await sleep(CREATE_DELAY_MS);
    if (mine !== sequence) return region;
    region.textContent = '';
    await sleep(CLEAR_DELAY_MS);
    if (mine !== sequence) return region;
    region.textContent = String(message);
    return region;
  }

  const api = { announce, ensureRegion, REGION_ID };
  root.ImageAccess = root.ImageAccess || {};
  root.ImageAccess.announcer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
