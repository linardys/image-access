// ImageAccess AI — RF08: perguntas sobre a última imagem analisada.
import { ApiError } from '../shared/api-client.js';
import { ask } from '../shared/describer.js';
import { Speech } from '../shared/messages.js';
import { getSettings } from '../shared/settings.js';

const $ = (id) => document.getElementById(id);
let busy = false;

function announce(text) {
  const s = $('status');
  s.textContent = '';
  setTimeout(() => (s.textContent = text), 80);
}

function addTurn(question, answer) {
  const li = document.createElement('li');
  const q = document.createElement('p');
  q.textContent = `Pergunta: ${question}`;
  const a = document.createElement('p');
  a.textContent = `Resposta: ${answer}`; // textContent: nada vindo da IA é interpretado como HTML
  li.append(q, a);
  $('conversation').append(li);
}

async function init() {
  const { lastCapture, lastDescription } = await chrome.storage.session.get(['lastCapture', 'lastDescription']);
  if (!lastCapture) {
    $('last-description').textContent = Speech.errors.NO_PREVIOUS_IMAGE;
    $('ask').disabled = true;
    return;
  }
  $('last-description').textContent = lastDescription
    ? `Última descrição, do site ${lastCapture.host}: ${lastDescription}`
    : `Última imagem capturada no site ${lastCapture.host}.`;
  $('question').focus();
}

$('ask-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (busy) return;
  const question = $('question').value.trim();
  if (!question) return;
  const settings = await getSettings();
  const { lastCapture, lastDescription } = await chrome.storage.session.get(['lastCapture', 'lastDescription']);
  if (!lastCapture) {
    announce(Speech.errors.NO_PREVIOUS_IMAGE);
    return;
  }
  busy = true;
  $('ask').disabled = true;
  announce('Pensando. Aguarde.');
  try {
    const res = await ask(settings, {
      dataUrl: lastCapture.dataUrl,
      question,
      previousDescription: lastDescription,
      language: settings.language,
    });
    addTurn(question, res.answer);
    announce(res.answer);
    $('question').value = '';
  } catch (e) {
    const code = e instanceof ApiError ? e.code : 'AI_UNAVAILABLE';
    announce(Speech.errors[code] || Speech.errors.AI_UNAVAILABLE);
    if (['NO_API_KEY', 'INVALID_KEY', 'CONSENT_REQUIRED', 'LOCAL_NOT_READY'].includes(code)) chrome.runtime.openOptionsPage();
  } finally {
    busy = false;
    $('ask').disabled = false;
    $('question').focus();
  }
});

$('close').addEventListener('click', () => window.close());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.close();
});

init();
