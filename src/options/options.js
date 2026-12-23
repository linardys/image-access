import { ApiError, checkHealth, validateBackendUrl } from '../shared/api-client.js';
import { testGeminiKey } from '../shared/gemini-client.js';
import { Speech } from '../shared/messages.js';
import {
  CONSENT_VERSION, GEMINI_MODELS, clearHistory, getGeminiKey, getHistory, getSettings, getTestApiBase,
  hasConsent, saveSettings, setGeminiKey,
} from '../shared/settings.js';

const $ = (id) => document.getElementById(id);
const HOSTS = { origins: ['https://*/*', 'http://*/*'] };

function setStatus(text) {
  const s = $('status');
  s.textContent = '';
  setTimeout(() => (s.textContent = text), 60);
}

for (const m of GEMINI_MODELS) {
  const o = document.createElement('option');
  o.value = m.id;
  o.textContent = m.label;
  $('geminiModel').append(o);
}

function showGroups(mode) {
  $('group-gemini').hidden = mode !== 'gemini';
  $('group-servidor').hidden = mode !== 'servidor';
}

async function render() {
  const st = await getSettings();
  $(`mode-${st.connectionMode}`).checked = true;
  showGroups(st.connectionMode);
  if (![...$('geminiModel').options].some((o) => o.value === st.geminiModel)) {
    const o = document.createElement('option');
    o.value = o.textContent = st.geminiModel;
    $('geminiModel').append(o);
  }
  $('geminiModel').value = st.geminiModel;
  const key = await getGeminiKey();
  $('key-state').textContent = key
    ? 'Chave salva neste computador.'
    : 'Nenhuma chave salva ainda. Siga os passos abaixo.';
  $('remove-key').disabled = !key;
  $('enabled').checked = st.enabled;
  $('allowProminentFallback').checked = st.allowProminentFallback;
  $(`verbosity-${st.verbosity}`).checked = true;
  $(`level-${st.descriptionLevel}`).checked = true;
  $('language').value = st.language;
  $('historyEnabled').checked = st.historyEnabled;
  $('backendUrl').value = st.backendUrl;
  $('clientToken').value = st.clientToken;
  const ok = hasConsent(st);
  $('consent-state').textContent = ok
    ? 'Consentimento aceito.'
    : 'Consentimento pendente: a extensão não captura nada até você aceitar.';
  $('consent-accept').disabled = ok;
  $('consent-revoke').disabled = !ok;

  const cmds = await chrome.commands.getAll();
  const sc = (name) => (cmds.find((c) => c.name === name) || {}).shortcut || 'não definido';
  $('shortcut-describe').textContent = sc('describe-image');
  $('shortcut-ask').textContent = sc('ask-question');

  const granted = await chrome.permissions.contains(HOSTS);
  $('hosts-state').textContent = granted
    ? 'Download da imagem original: permitido.'
    : 'Download da imagem original: não permitido (usando recorte de tela quando necessário).';
  $('hosts-grant').disabled = granted;
  $('hosts-revoke').disabled = !granted;
}

$('consent-accept').addEventListener('click', async () => {
  await saveSettings({ consentVersion: CONSENT_VERSION });
  await render();
  setStatus('Consentimento aceito. O ImageAccess AI está pronto para uso.');
});

$('consent-revoke').addEventListener('click', async () => {
  await saveSettings({ consentVersion: 0 });
  await chrome.storage.session.remove(['lastCapture', 'lastDescription']);
  await render();
  setStatus('Consentimento revogado. A última captura foi apagada da memória.');
});

for (const id of ['enabled', 'allowProminentFallback', 'historyEnabled']) {
  $(id).addEventListener('change', async (e) => {
    await saveSettings({ [id]: e.target.checked });
    setStatus('Preferência salva.');
  });
}

for (const name of ['verbosity', 'descriptionLevel']) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((r) =>
    r.addEventListener('change', async (e) => {
      await saveSettings({ [name]: e.target.value });
      setStatus('Preferência salva.');
    })
  );
}

$('language').addEventListener('change', async (e) => {
  await saveSettings({ language: e.target.value });
  setStatus('Idioma salvo.');
});

document.querySelectorAll('input[name="connectionMode"]').forEach((r) =>
  r.addEventListener('change', async (e) => {
    await saveSettings({ connectionMode: e.target.value });
    showGroups(e.target.value);
    setStatus(e.target.value === 'gemini' ? 'Usando o Gemini direto, com a sua chave.' : 'Usando um servidor ImageAccess.');
  })
);

$('open-aistudio').addEventListener('click', () => chrome.tabs.create({ url: 'https://aistudio.google.com/app/apikey' }));

$('save-key').addEventListener('click', async () => {
  const key = $('geminiKey').value.trim();
  if (!key) {
    setStatus('O campo da chave está vazio. Cole a chave e tente de novo.');
    $('geminiKey').focus();
    return;
  }
  await setGeminiKey(key);
  $('geminiKey').value = '';
  await render();
  setStatus('Chave salva. Agora ative Testar chave para conferir.');
});

$('remove-key').addEventListener('click', async () => {
  await setGeminiKey('');
  await render();
  setStatus('Chave apagada deste computador.');
});

$('test-key').addEventListener('click', async () => {
  const typed = $('geminiKey').value.trim();
  const apiKey = typed || (await getGeminiKey());
  if (!apiKey) {
    setStatus('Nenhuma chave para testar. Cole a chave no campo e ative Salvar chave.');
    return;
  }
  setStatus('Testando a chave.');
  try {
    const st = await getSettings();
    await testGeminiKey({ apiKey, model: st.geminiModel, apiBase: await getTestApiBase() });
    setStatus(`Chave funcionando. Modelo: ${st.geminiModel}.${typed ? ' Lembre de ativar Salvar chave.' : ''}`);
  } catch (e) {
    const code = e instanceof ApiError ? e.code : 'CONNECTION_FAILED';
    setStatus(Speech.errors[code] || Speech.errors.CONNECTION_FAILED);
  }
});

$('geminiModel').addEventListener('change', async (e) => {
  await saveSettings({ geminiModel: e.target.value });
  setStatus('Modelo salvo.');
});

$('save-service').addEventListener('click', async () => {
  const raw = $('backendUrl').value.trim();
  if (raw) {
    const v = validateBackendUrl(raw);
    if (!v.ok) {
      setStatus(`Endereço não salvo. ${v.reason}`);
      $('backendUrl').focus();
      return;
    }
    await saveSettings({ backendUrl: v.url, clientToken: $('clientToken').value });
  } else {
    await saveSettings({ backendUrl: '', clientToken: $('clientToken').value });
  }
  await render();
  setStatus('Servidor salvo.');
});

$('check-service').addEventListener('click', async () => {
  const v = validateBackendUrl($('backendUrl').value);
  if (!v.ok) {
    setStatus(`Não foi possível verificar. ${v.reason}`);
    return;
  }
  setStatus('Verificando conexão.');
  try {
    const h = await checkHealth({ baseUrl: v.url, token: $('clientToken').value });
    setStatus(
      h.status === 'ok'
        ? `Conexão funcionando. Modelo: ${h.model}.`
        : 'O serviço respondeu, mas está sem chave de API configurada.'
    );
  } catch (e) {
    const code = e instanceof ApiError ? e.code : 'CONNECTION_FAILED';
    setStatus(Speech.errors[code] || Speech.errors.CONNECTION_FAILED);
  }
});

$('show-history').addEventListener('click', async () => {
  const list = $('history-list');
  list.textContent = '';
  const items = await getHistory();
  $('h-history-list').hidden = items.length === 0;
  for (const h of items) {
    const li = document.createElement('li');
    const when = new Date(h.at).toLocaleString('pt-BR');
    const result = h.status === 'ok' ? h.description : `falha (${Speech.errors[h.status] || h.status})`;
    li.textContent = `${when}, ${h.host}: ${result}`;
    list.append(li);
  }
  setStatus(items.length ? `${items.length} descrições no histórico.` : 'O histórico está vazio.');
});

$('clear-history').addEventListener('click', async () => {
  await clearHistory();
  $('history-list').textContent = '';
  $('h-history-list').hidden = true;
  setStatus('Histórico apagado.');
});

$('open-shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

$('hosts-grant').addEventListener('click', async () => {
  const ok = await chrome.permissions.request(HOSTS);
  await render();
  setStatus(ok ? 'Permissão concedida.' : 'Permissão não concedida.');
});

$('hosts-revoke').addEventListener('click', async () => {
  await chrome.permissions.remove(HOSTS);
  await render();
  setStatus('Permissão removida.');
});

$('show-last').addEventListener('click', async () => {
  const { lastCapture } = await chrome.storage.session.get('lastCapture');
  const img = $('last-image');
  if (!lastCapture) {
    img.hidden = true;
    $('last-info').textContent = '';
    setStatus('Nenhuma captura nesta sessão do navegador.');
    return;
  }
  img.src = lastCapture.dataUrl;
  img.alt = `Última captura, ${lastCapture.width} por ${lastCapture.height} pixels`;
  img.hidden = false;
  $('last-info').textContent =
    `Site: ${lastCapture.host}. Identificação: ${lastCapture.detection}. Captura: ${lastCapture.method}. ` +
    `${lastCapture.width} por ${lastCapture.height} pixels, ${Math.round(lastCapture.bytes / 1024)} KB.`;
  setStatus('Última captura exibida abaixo.');
});

render();
