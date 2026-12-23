// ImageAccess AI — Captura e normalização da imagem (RF03).
//
// Ordem de tentativa:
//   1. data: URL ou <canvas> não "contaminado"  -> usa os pixels diretamente.
//   2. URL http(s) original                       -> fetch sem cookies; funciona se o
//      servidor permitir CORS ou se o usuário concedeu a permissão opcional de hosts.
//   3. Recorte da área visível da aba             -> chrome.tabs.captureVisibleTab
//      (coberto pela permissão activeTab) recortado nos limites do elemento.
//
// Nunca envia a página inteira: o recorte é sempre limitado ao retângulo da imagem.

export const MAX_SIDE = 1568; // lado máximo enviado ao modelo
export const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
export const FETCH_TIMEOUT_MS = 8000;
export const MIN_CAPTURE_SIDE = 16;

/** Dimensões que cabem em maxSide preservando a proporção. Função pura. */
export function fitWithin(width, height, maxSide = MAX_SIDE) {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Converte o retângulo do elemento (px CSS, relativo à viewport) em retângulo de
 * pixels no bitmap da captura de tela. Usa a razão bitmap/viewport, o que já
 * cobre devicePixelRatio e zoom do navegador. Função pura.
 */
export function computeCrop({ rect, viewport, bitmapWidth, bitmapHeight }) {
  if (!rect || !viewport || !viewport.width || !viewport.height) return null;
  const sx = bitmapWidth / viewport.width;
  const sy = bitmapHeight / viewport.height;
  const left = Math.max(0, Math.floor(rect.x * sx));
  const top = Math.max(0, Math.floor(rect.y * sy));
  const right = Math.min(bitmapWidth, Math.ceil((rect.x + rect.width) * sx));
  const bottom = Math.min(bitmapHeight, Math.ceil((rect.y + rect.height) * sy));
  const width = right - left;
  const height = bottom - top;
  if (width < MIN_CAPTURE_SIDE || height < MIN_CAPTURE_SIDE) return null;
  return { x: left, y: top, width, height };
}

export class CaptureError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) bin += String.fromCharCode.apply(null, buf.subarray(i, i + CHUNK));
  return `data:${blob.type};base64,${btoa(bin)}`;
}

/** Redimensiona e codifica em JPEG (ou PNG se houver transparência relevante é aceitável perder). */
export async function encodeBitmap(bitmap, crop) {
  const src = crop || { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
  const out = fitWithin(src.width, src.height);
  const canvas = new OffscreenCanvas(out.width, out.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // fundo branco para imagens com transparência
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, src.x, src.y, src.width, src.height, 0, 0, out.width, out.height);
  let quality = 0.88;
  let blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  while (blob.size > MAX_OUTPUT_BYTES && quality > 0.5) {
    quality -= 0.15;
    blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  }
  return { dataUrl: await blobToDataUrl(blob), width: out.width, height: out.height, bytes: blob.size, mime: 'image/jpeg' };
}

async function bitmapFromDataUrl(dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  return createImageBitmap(blob);
}

/** Tenta baixar a imagem original. Lança CaptureError em qualquer falha. */
export async function fetchOriginal(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new CaptureError('IMAGE_UNAVAILABLE', 'URL inválida');
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new CaptureError('IMAGE_UNAVAILABLE', 'Protocolo não suportado');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  let blob;
  try {
    const res = await fetch(parsed.href, { credentials: 'omit', mode: 'cors', cache: 'force-cache', signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) throw new CaptureError('IMAGE_PROTECTED', `HTTP ${res.status}`);
    if (!res.ok) throw new CaptureError('IMAGE_UNAVAILABLE', `HTTP ${res.status}`);
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (!type.startsWith('image/')) throw new CaptureError('IMAGE_UNAVAILABLE', `Tipo ${type}`);
    if (type.includes('svg')) throw new CaptureError('IMAGE_UNAVAILABLE', 'SVG não decodificável no service worker');
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_DOWNLOAD_BYTES) throw new CaptureError('IMAGE_UNAVAILABLE', 'Imagem grande demais');
    blob = await res.blob(); // dentro do limite de tempo: o download pode parar no meio
  } catch (e) {
    if (e instanceof CaptureError) throw e;
    throw new CaptureError(e.name === 'AbortError' ? 'TIMEOUT' : 'IMAGE_PROTECTED', String(e.message || e));
  } finally {
    clearTimeout(timer);
  }
  if (blob.size > MAX_DOWNLOAD_BYTES) throw new CaptureError('IMAGE_UNAVAILABLE', 'Imagem grande demais');
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new CaptureError('IMAGE_UNAVAILABLE', 'Formato não decodificável');
  }
  if (bitmap.width < MIN_CAPTURE_SIDE || bitmap.height < MIN_CAPTURE_SIDE) {
    throw new CaptureError('NO_VISUAL_CONTENT', 'Imagem minúscula');
  }
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  const encoded = await encodeBitmap(bitmap);
  bitmap.close();
  return { ...encoded, method: 'original', sourceWidth, sourceHeight };
}

export async function fromDataUrl(dataUrl, method = 'original') {
  const bitmap = await bitmapFromDataUrl(dataUrl);
  const encoded = await encodeBitmap(bitmap);
  bitmap.close();
  return { ...encoded, method };
}

/** Recorta a região do elemento a partir de uma captura da área visível da aba. */
export async function captureRegion(windowId, rect, viewport) {
  let shot;
  try {
    shot = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  } catch (e) {
    throw new CaptureError('CAPTURE_FAILED', String(e.message || e));
  }
  const bitmap = await bitmapFromDataUrl(shot);
  const crop = computeCrop({ rect, viewport, bitmapWidth: bitmap.width, bitmapHeight: bitmap.height });
  if (!crop) {
    bitmap.close();
    throw new CaptureError('CAPTURE_FAILED', 'Elemento fora da área visível');
  }
  const encoded = await encodeBitmap(bitmap, crop);
  bitmap.close();
  return { ...encoded, method: 'screenshot' };
}
