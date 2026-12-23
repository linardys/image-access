/*
 * ImageAccess AI — Avaliação da qualidade do texto alternativo.
 *
 * Classifica o nome acessível de uma imagem para diferenciar:
 *   - "ausente"     : sem alt / aria-label / aria-labelledby / title
 *   - "decorativa"  : alt="" ou role="presentation"/"none" ou aria-hidden
 *   - "generica"    : "imagem", "foto", "image", "logo", "banner"...
 *   - "arquivo"     : parece nome de arquivo (IMG_1234.jpg, foto-final.png)
 *   - "automatica"  : texto gerado automaticamente ("Pode ser uma imagem de...")
 *   - "curta"       : uma ou duas palavras
 *   - "adequada"    : demais casos
 *
 * Script clássico (sem módulos) porque é injetado por chrome.scripting.
 * Também exporta via module.exports para os testes em Node.
 */
(function (root) {
  'use strict';

  const GENERIC_WORDS = new Set([
    'imagem', 'imagens', 'foto', 'fotos', 'fotografia', 'figura', 'ilustração', 'ilustracao',
    'image', 'images', 'photo', 'photos', 'picture', 'pic', 'img', 'graphic', 'icon', 'ícone',
    'icone', 'logo', 'logotipo', 'banner', 'thumbnail', 'miniatura', 'avatar', 'placeholder',
    'sem título', 'sem titulo', 'untitled', 'null', 'undefined', 'alt', 'spacer', 'blank',
  ]);

  // Textos que plataformas geram automaticamente (ex.: Instagram/Facebook).
  const AUTO_PATTERNS = [
    /pode ser uma imagem de/i,
    /nenhuma descrição de foto disponível/i,
    /nenhuma descricao de foto disponivel/i,
    /may be an image of/i,
    /no photo description available/i,
    /^photo by .+ on .+\d{4}/i,
    /^foto de .+ em .+\d{4}/i,
    /^image may contain/i,
  ];

  const FILE_PATTERN = /^[\w\-. ()]+\.(jpe?g|png|gif|webp|avif|svg|bmp|tiff?|heic)$/i;
  const CAMERA_PATTERN = /^(img|dsc|dcim|pxl|screenshot|captura de tela|whatsapp image)[\s_\-]?[\d\-_ .:]+/i;

  function normalize(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  }

  /**
   * @param {string|null|undefined} text  Nome acessível (null = atributo ausente)
   * @param {{decorative?: boolean}} [opts]
   * @returns {{status: string, adequate: boolean, text: string, reason: string}}
   */
  function classifyAlt(text, opts) {
    const decorative = Boolean(opts && opts.decorative);
    if (decorative) {
      return { status: 'decorativa', adequate: false, text: '', reason: 'Marcada como decorativa' };
    }
    if (text === null || text === undefined) {
      return { status: 'ausente', adequate: false, text: '', reason: 'Sem texto alternativo' };
    }
    const t = normalize(text);
    if (t === '') {
      return { status: 'decorativa', adequate: false, text: '', reason: 'Texto alternativo vazio' };
    }
    const lower = t.toLowerCase().replace(/[.!:;,]+$/, '');
    if (AUTO_PATTERNS.some((re) => re.test(t))) {
      return { status: 'automatica', adequate: false, text: t, reason: 'Texto gerado automaticamente pela plataforma' };
    }
    if (FILE_PATTERN.test(t) || CAMERA_PATTERN.test(t)) {
      return { status: 'arquivo', adequate: false, text: t, reason: 'Texto parece nome de arquivo' };
    }
    if (GENERIC_WORDS.has(lower) || /^(imagem|foto|image|photo|picture)\s*\d*$/i.test(lower)) {
      return { status: 'generica', adequate: false, text: t, reason: 'Texto alternativo genérico' };
    }
    const words = lower.split(' ').filter(Boolean);
    if (words.length <= 2 && t.length < 20) {
      return { status: 'curta', adequate: false, text: t, reason: 'Texto alternativo muito curto' };
    }
    return { status: 'adequada', adequate: true, text: t, reason: 'Texto alternativo aparentemente adequado' };
  }

  const LABELS = {
    ausente: 'sem texto alternativo',
    decorativa: 'marcada como decorativa',
    generica: 'texto alternativo genérico',
    arquivo: 'texto alternativo é um nome de arquivo',
    automatica: 'texto alternativo automático da plataforma',
    curta: 'texto alternativo muito curto',
    adequada: 'texto alternativo aparentemente adequado',
  };

  function altStatusLabel(status) {
    return LABELS[status] || status;
  }

  const api = { classifyAlt, altStatusLabel, normalize };
  root.ImageAccess = root.ImageAccess || {};
  root.ImageAccess.altQuality = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
