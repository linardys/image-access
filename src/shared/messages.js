// ImageAccess AI — Mensagens faladas e códigos de erro (seção 8 do prompt).
// Todas as mensagens são anunciadas pelo leitor de tela via live region.

export const ErrorCode = Object.freeze({
  NO_IMAGE: 'NO_IMAGE',
  IMAGE_UNAVAILABLE: 'IMAGE_UNAVAILABLE',
  IMAGE_PROTECTED: 'IMAGE_PROTECTED',
  CAPTURE_FAILED: 'CAPTURE_FAILED',
  CONNECTION_FAILED: 'CONNECTION_FAILED',
  AI_UNAVAILABLE: 'AI_UNAVAILABLE',
  TIMEOUT: 'TIMEOUT',
  NO_VISUAL_CONTENT: 'NO_VISUAL_CONTENT',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
  RATE_LIMITED: 'RATE_LIMITED',
  RESTRICTED_PAGE: 'RESTRICTED_PAGE',
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  DISABLED: 'DISABLED',
  BUSY: 'BUSY',
  IMAGE_IN_FRAME: 'IMAGE_IN_FRAME',
  UNAUTHORIZED: 'UNAUTHORIZED',
  NO_PREVIOUS_IMAGE: 'NO_PREVIOUS_IMAGE',
  NO_API_KEY: 'NO_API_KEY',
  INVALID_KEY: 'INVALID_KEY',
  INVALID_MODEL: 'INVALID_MODEL',
  NO_SERVICE: 'NO_SERVICE',
  LOCAL_UNSUPPORTED: 'LOCAL_UNSUPPORTED',
  LOCAL_NOT_READY: 'LOCAL_NOT_READY',
  LOCAL_FAILED: 'LOCAL_FAILED',
});

export const Speech = Object.freeze({
  analyzing: 'Analisando imagem. Aguarde.',
  stillAnalyzing: 'Ainda analisando. Aguarde.',
  errors: {
    NO_IMAGE:
      'Nenhuma imagem encontrada no elemento em foco. Leve o foco até a imagem, ou use o comando do NVDA para mover o mouse até o objeto de navegação, e tente novamente.',
    IMAGE_UNAVAILABLE: 'A imagem ainda não foi carregada ou não está disponível.',
    IMAGE_PROTECTED: 'Esta imagem é protegida e não pôde ser capturada.',
    CAPTURE_FAILED: 'Falha ao capturar a imagem. Tente novamente.',
    CONNECTION_FAILED: 'Falha na conexão com o serviço de descrição. Verifique sua internet.',
    AI_UNAVAILABLE: 'O serviço de inteligência artificial está indisponível no momento.',
    TIMEOUT: 'O tempo de processamento foi excedido. Tente novamente.',
    NO_VISUAL_CONTENT: 'A imagem não tem conteúdo visual relevante.',
    INVALID_RESPONSE: 'O serviço retornou uma resposta inválida.',
    RATE_LIMITED: 'Limite de solicitações atingido. Aguarde alguns instantes.',
    RESTRICTED_PAGE: 'O Chrome não permite que extensões leiam esta página.',
    CONSENT_REQUIRED:
      'Para enviar imagens pela internet, é preciso aceitar o termo de privacidade do ImageAccess AI. A página de opções foi aberta.',
    DISABLED: 'O ImageAccess AI está desativado nas opções.',
    BUSY: 'Já existe uma análise em andamento nesta aba.',
    IMAGE_IN_FRAME:
      'O foco está dentro de um quadro incorporado de outro site. Esta versão ainda não analisa imagens dentro de quadros.',
    UNAUTHORIZED: 'O serviço de descrição recusou o token de acesso. Verifique as opções da extensão.',
    NO_PREVIOUS_IMAGE: 'Nenhuma imagem foi analisada ainda nesta sessão. Descreva uma imagem antes de fazer perguntas.',
    NO_API_KEY: 'Falta configurar sua chave do Gemini. A página de opções foi aberta.',
    INVALID_KEY: 'A chave do Gemini é inválida ou não tem permissão. Verifique a chave nas opções da extensão.',
    INVALID_MODEL: 'O modelo do Gemini escolhido não está disponível para a sua chave. Escolha outro nas opções.',
    NO_SERVICE: 'Endereço do servidor não configurado nas opções.',
    LOCAL_UNSUPPORTED: 'Este computador não é compatível com a descrição local.',
    LOCAL_NOT_READY: 'Para ter a descrição visual, baixe a inteligência artificial local nas opções da extensão.',
    LOCAL_FAILED: 'A descrição local falhou. Tente novamente.',
  },
});

const METHOD_LABEL = {
  foco: 'pelo foco',
  ponteiro: 'pela posição do mouse',
  selecao: 'pela seleção',
};

// [rótulo, gênero gramatical] para a concordância ("identificada"/"identificado").
const KIND_LABEL = {
  img: ['Imagem', 'f'],
  svg: ['Gráfico vetorial', 'm'],
  canvas: ['Área de desenho', 'f'],
  'input-image': ['Botão de imagem', 'm'],
  'role-img': ['Imagem', 'f'],
  'css-background': ['Imagem de fundo', 'f'],
};

const CAPTURE_LABEL = {
  original: 'em qualidade original',
  canvas: 'a partir da área de desenho',
  screenshot: 'por recorte da tela',
};

/**
 * Monta o anúncio de diagnóstico da Fase 2 (antes da integração com IA).
 * Função pura — testada em tests/unit.
 */
export function buildDiagnosticSpeech({ method, info, alt, capture, verbosity }) {
  const parts = [];
  if (method === 'destaque') {
    parts.push('Atenção: nenhuma imagem associada ao foco. Usei a imagem mais visível na tela.');
  }
  const [label, gender] = KIND_LABEL[info.kind] || KIND_LABEL.img;
  const end = gender === 'm' ? 'o' : 'a';
  let kind = label;
  if (info.container) kind += info.container.type === 'link' ? ' dentro de link' : ' dentro de botão';
  if (verbosity === 'curto') {
    parts.push(`${kind} capturad${end}. ${capitalize(alt.label)}.`);
    return parts.join(' ');
  }
  parts.push(`${kind} identificad${end}${METHOD_LABEL[method] ? ' ' + METHOD_LABEL[method] : ''}.`);
  parts.push(`${capitalize(alt.label)}.`);
  if (alt.text) parts.push(`Texto atual: ${alt.text}.`);
  const how = CAPTURE_LABEL[capture.method] ? ` ${CAPTURE_LABEL[capture.method]}` : '';
  parts.push(`Capturad${end}${how}, ${capture.width} por ${capture.height} pixels.`);
  parts.push('Serviço de descrição não configurado nas opções.');
  return parts.join(' ');
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

const ALT_SHORT = {
  ausente: 'a página não tem texto alternativo para esta imagem',
  decorativa: 'a página marca esta imagem como decorativa',
  generica: 'o texto alternativo da página é genérico',
  arquivo: 'o texto alternativo da página é um nome de arquivo',
  automatica: 'o texto alternativo da página foi gerado automaticamente',
  curta: 'o texto alternativo da página é muito curto',
};

function sentence(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  return /[.!?…]$/.test(t) ? t : t + '.';
}

/** Aviso quando a imagem não é exatamente a do foco. Vazio se a associação é direta. Função pura. */
export function targetNotice({ method, relation }) {
  if (method === 'destaque') return 'Atenção: imagem escolhida pela visibilidade, não pelo foco.';
  const where = { ponteiro: 'do mouse', selecao: 'da seleção' }[method] || 'do foco';
  if (relation === 'grupo') return `Imagem do mesmo item ${where}.`;
  if (relation === 'proxima') return `Atenção: imagem próxima ${where}. Pode não ser a que você procura.`;
  if (method === 'ponteiro') return 'Imagem na posição do mouse.';
  return '';
}

/** O que a própria página informa sobre a imagem. Vazio se não informa nada. Função pura. */
export function buildPageInfo({ info, alt }) {
  const parts = [];
  if (alt && alt.text) parts.push('Texto alternativo: ' + sentence(alt.text));
  const { caption, postText } = info.context;
  if (caption) parts.push('Legenda: ' + sentence(caption));
  const label = info.container && info.container.label;
  if (label && label !== (alt && alt.text)) {
    parts.push((info.container.type === 'link' ? 'Dentro do link: ' : 'Dentro do botão: ') + sentence(label));
  }
  if (postText) parts.push('Texto da publicação: ' + sentence(postText.slice(0, 300)));
  return parts.join(' ');
}

/** Anúncio sem IA: deixa claro que não é uma descrição visual. Função pura. */
export function buildPageOnlySpeech({ reason, info, alt, method, relation }) {
  const page = buildPageInfo({ info, alt });
  return [
    targetNotice({ method, relation }),
    'Sem descrição visual.',
    page ? `Apenas informações da página. ${page}` : 'A página não informa nada sobre esta imagem.',
    reason,
  ].filter(Boolean).join(' ');
}

/**
 * Monta o anúncio final com a descrição da IA (Fase 3). Função pura.
 * @param {{result: object, alt: {status: string}, method: string, relation: string, verbosity: string}} p
 */
export function buildDescriptionSpeech({ result, alt, method, relation, verbosity, pageInfo }) {
  const parts = [];
  const notice = targetNotice({ method, relation });
  if (notice) parts.push(notice);
  if (result.no_relevant_content) {
    parts.push(Speech.errors.NO_VISUAL_CONTENT);
    if (result.description) parts.push(sentence(result.description));
    return parts.join(' ');
  }
  parts.push('Descrição da imagem: ' + sentence(result.description));
  if (pageInfo) parts.push('Informações da página. ' + pageInfo);
  if (verbosity !== 'curto') {
    if (result.uncertainty) parts.push('Observação: ' + sentence(result.uncertainty));
    if (alt && ALT_SHORT[alt.status]) parts.push(capitalize(ALT_SHORT[alt.status]) + '.');
  }
  return parts.join(' ');
}
