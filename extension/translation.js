'use strict';
const { MSG } = self.CRSubFix.protocol;
const R = self.CRSubFix.relay;
const I = self.CRSubFix.i18n;
const t = (text, params) => I.t(text, params);
const el = id => document.getElementById(id);
const manifest = chrome.runtime?.getManifest?.();
el('version').textContent = manifest?.version_name || manifest?.version || '';
const errors = {
  INVALID_REASONING_EFFORT: '思考程度无效。',
  INVALID_SERVICE_TIER: '中转加速档无效。',
  BACKGROUND_UNAVAILABLE: '扩展后台未响应。请重新加载扩展，再打开翻译设置重试。',
  REASONING_EFFORT_UNSUPPORTED: '此模型拒绝了思考程度设置。请试用服务商默认值；若模型必须思考，请选低。',
  SERVICE_TIER_UNSUPPORTED: '服务商拒绝了加速档。请检查中转设置，或使用普通翻译。',
  INVALID_MODE: '翻译模式无效。',
  INVALID_GLOSSARY: '术语表应是 JSON 对象，键和值为非空文本；最多 200 项，每项不超过 200 字符。',
  STREAM_NOT_SUPPORTED: '接口未返回 SSE 流，请核对协议或切换分批模式。',
  STREAM_INVALID_JSONL: '模型未按逐条 JSON 格式返回字幕。已收到的完整条目会保留。',
  STREAM_FIRST_TIMEOUT: '等待首次文本输出超时；服务端可能已经计费。',
  STREAM_IDLE_TIMEOUT: '流式输出长时间没有新文本；已完成字幕会保留。',
  STREAM_TOTAL_TIMEOUT: '达到 15 分钟流式请求安全上限。',
  STREAM_PROVIDER_ERROR: '服务商返回流式错误。',
  STREAM_ITEMS_PENDING: '流式输出已结束，但部分条目无有效译文。完整字幕已保留；播放页 Retry 只请求缺失条目。',
  KEY_REQUIRED: '请输入 API Key。更换服务商或域名后需重新输入密钥。',
  INVALID_KEY: '密钥包含空白字符或过长，请检查。',
  MODEL_REQUIRED: '请填写有效的模型 ID。',
  INVALID_BASE_URL: 'Base URL 无效，不支持用户名、密码、查询参数或片段。',
  BASE_URL_NOT_ENDPOINT: 'Base URL 应是接口前缀，例如 /v1，不包含 /chat/completions 或 /responses。',
  HTTPS_REQUIRED: '远程服务必须使用 HTTPS；仅 localhost 和 127.0.0.1 支持 HTTP。',
  INVALID_LIMITS: '请求限制超出范围。',
  HOST_PERMISSION_REQUIRED: '尚未授权访问服务地址。请再次保存并允许授权。',
  PERMISSION_DENIED: '未授予网络权限，设置未保存。',
  SECURE_STORAGE_UNAVAILABLE: '无法隔离密钥存储，请更新浏览器。',
  TIMEOUT_UNKNOWN: '请求超时，服务端可能已经计费。请检查模型速度或减少批量条数。',
  NETWORK_UNKNOWN: '连接失败，可能已经计费。请检查地址、网络或重定向。',
  INVALID_RESPONSE: '返回格式不兼容，请核对模型和接口协议。',
  ID_MISMATCH: '模型返回的字幕条目不完整，请减少每批条数或更换模型。',
  ITEM_COUNT_MISMATCH: '模型返回的字幕条数不符。',
  DUPLICATE_ITEM_ID: '模型返回了重复的字幕编号。',
  INVALID_ITEM_ID: '模型返回了无效的字幕编号。',
  INVALID_ITEM_TEXT: '模型返回了空白或无效的译文。',
  INCOMPLETE_RESPONSE: '模型返回未完成，请减少每批条数。',
  CONFIG_CHANGED: '测试过程中配置已更改，请重新测试。',
  HTTP_401: '鉴权失败，请检查密钥。',
  HTTP_403: '服务拒绝访问，请检查权限或余额。',
  HTTP_404: '未找到接口或模型，请检查 Base URL、协议和模型 ID。',
  HTTP_429: '服务限流或额度不足，请稍后手动重试。',
  BUDGET_EXCEEDED: '达到每小时测试请求安全上限，请稍后再试。',
  BUSY: '后台正在处理其他请求，请稍后再试。',
};
const labels = { 'zh-CN': '简体中文', 'zh-TW': '繁体中文', 'en-US': '英语（美国）', 'en-GB': '英语（英国）',
  'ja-JP': '日语', 'ko-KR': '韩语', 'de-DE': '德语', 'es-419': '西班牙语（拉美）', 'es-ES': '西班牙语',
  'fr-FR': '法语', 'pt-BR': '葡萄牙语（巴西）', 'pt-PT': '葡萄牙语（葡萄牙）', 'it-IT': '意大利语', 'ru-RU': '俄语' };
el('source').add(new Option(t('自动选择'), ''));
el('target').add(new Option('', 'auto'));
for (const [code, label] of Object.entries(labels)) {
  el('source').add(new Option(t(code === 'ja-JP' ? '英语（日语音轨）' : label), code));
  el('target').add(new Option(t(label), code));
}
const japaneseSource = new Option(t(labels['ja-JP']), 'official-ja-JP');
el('source').add(japaneseSource);
let busy = false;
let savedState = null;
let modelsLoading = false;
let modelListRevision = 0;
let modelMessage = null;
let currentStatus = { text: '正在读取设置…', error: false, params: undefined };
function status(text, error = false, params) {
  currentStatus = { text, error, params };
  el('status').textContent = t(text, params);
  el('status').dataset.error = String(error);
}
function failure(e) {
  if (self.CRSubFix.localErrors?.[e.message]) {
    status(self.CRSubFix.localErrors[e.message], true); return;
  }
  if (e.message === 'INCOMPLETE_RESPONSE' && el('translationMode').value === 'episode-stream') {
    status('流式输出未完整结束，请核对接口和模型的输出限制。不会自动重发请求。', true);
  } else if (errors[e.message]) {
    status(errors[e.message], true);
  } else if (/^[A-Z0-9_]+$/.test(e.message)) {
    status('操作失败：{message}', true, { message: e.message });
  } else {
    status('操作失败：请重试', true);
  }
}
async function send(type, payload) {
  const res = await chrome.runtime.sendMessage({ type, payload });
  if (!res?.ok) throw new Error(res?.error || 'BACKGROUND_UNAVAILABLE');
  return res;
}
function providerVisibility() {
  const relay = el('provider').value === 'relay';
  const local = el('provider').value === 'local';
  el('localFields').hidden = !local;
  el('apiKey').hidden = local;
  el('keyLabel').hidden = local;
  el('apiKey').disabled = local;
  el('clear').hidden = local;
  el('cloudTranslationFields').hidden = local;
  el('localPrivacy').hidden = !local;
  el('cloudPrivacy').hidden = local;
  for (const id of ['batchSize', 'maxChars', 'concurrency']) el(id).parentElement.hidden = local;
  el('save').textContent = t(local ? 'Save local settings' : '保存并授权');
  el('test').textContent = t(local ? 'Test local translation' : '测试连接');
  el('relayFields').hidden = !relay;
  el('relayFields').disabled = !relay;
  el('loadModels').disabled = modelsLoading;
  el('translationMode').disabled = !relay;
  el('glossary').disabled = !relay;
  el('workEnabled').disabled = !relay;
  el('episodeWorkFields').hidden = !relay;
  el('episodeWorkFields').disabled = !relay;
  el('episodeWork').disabled = !el('workEnabled').checked;
  el('workTimeout').disabled = !el('episodeWork').checked || !el('workEnabled').checked;
  const stream = relay && el('translationMode').value === 'episode-stream';
  for (const id of ['batchSize', 'maxChars', 'concurrency']) el(id).disabled = stream || local;
  el('timeoutLabel').textContent = t(stream ? '首段／空闲超时（秒）' : '超时（秒）');
}
function refreshUiLanguage() {
  el('source').options[0].textContent = t('自动选择');
  japaneseSource.textContent = t(labels['ja-JP']);
  const target = resolveTargetPreference('auto');
  el('target').options[0].textContent = t('跟随语言设置（{language}）', { language: t(labels[target]) });
  for (const [index, [code, label]] of Object.entries(labels).entries()) {
    el('source').options[index + 1].textContent = t(code === 'ja-JP' ? '英语（日语音轨）' : label);
    el('target').options[index + 1].textContent = t(label);
  }
  el('timeoutLabel').textContent = t(el('provider').value === 'relay' && el('translationMode').value === 'episode-stream'
    ? '首段／空闲超时（秒）' : '超时（秒）');
  el('apiKey').placeholder = t(savedState?.hasKey ? '留空保留当前密钥' : '输入密钥');
  if (savedState) {
    el('keyState').textContent = t(savedState.hasKey ? '已保存' : '未设置');
  }
  status(currentStatus.text, currentStatus.error, currentStatus.params);
  renderModelStatus();
}
function resolveTargetPreference(preference) {
  return self.CRSubFix.settings.resolveTarget(preference, I.getPreference());
}
I.watch(refreshUiLanguage);
I.ready.then(refreshUiLanguage);
function fill(state) {
  savedState = state;
  const c = state.config;
  for (const id of ['provider', 'baseUrl', 'protocol', 'model', 'batchSize', 'maxChars']) el(id).value = c[id];
  el('concurrency').value = c.concurrency ?? 2;
  el('translationMode').value = c.translationMode || 'batch';
  for (const id of ['reasoningEffort', 'quickServiceTier']) el(id).value = c[id] || '';
  el('quickDefault').checked = c.quickDefault === true;
  el('quickShortPrompt').checked = c.quickShortPrompt === true;
  el('glossary').value = Object.keys(c.glossary || {}).length ? JSON.stringify(c.glossary, null, 2) : '';
  el('timeout').value = c.timeoutMs / 1000;
  if (state.source && !Array.from(el('source').options).some(option => option.value === state.source)) {
    el('source').add(new Option(state.source, state.source));
  }
  el('source').value = state.source;
  el('target').value = state.targetPreference ?? state.target;
  el('enabled').checked = state.enabled;
  el('autoTranslate').checked = state.autoTranslate === true;
  el('autoOtherChinese').checked = state.autoOtherChinese !== false;
  el('workEnabled').checked = state.workEnabled === true;
  const work = R.workOptions(state.episodeWork);
  el('episodeWork').checked = work.enabled;
  el('workModel').value = work.model;
  el('workReasoning').value = work.reasoningEffort;
  el('workTier').value = work.serviceTier;
  el('workTimeout').value = work.timeoutMs / 1000;
  el('apiKey').value = '';
  el('apiKey').placeholder = t(state.hasKey ? '留空保留当前密钥' : '输入密钥');
  el('keyState').textContent = t(state.hasKey ? '已保存' : '未设置');
  el('test').disabled = c.provider !== 'local' && (!state.hasKey || !state.authorized);
  el('localPrepare').disabled = c.provider !== 'local';
  el('clear').disabled = !state.hasKey;
  resetModels();
  providerVisibility();
}
function payload() {
  let glossary;
  try { glossary = el('provider').value === 'local' ? {} : JSON.parse(el('glossary').value.trim() || '{}'); }
  catch (_) { throw new Error('INVALID_GLOSSARY'); }
  return {
    config: R.config({
      provider: el('provider').value, baseUrl: el('baseUrl').value,
      protocol: el('protocol').value, model: el('model').value,
      timeoutMs: Number(el('timeout').value) * 1000,
      batchSize: Number(el('batchSize').value), maxChars: Number(el('maxChars').value),
      concurrency: Number(el('concurrency').value),
      translationMode: el('translationMode').value, glossary,
      reasoningEffort: el('reasoningEffort').value, quickServiceTier: el('quickServiceTier').value,
      quickDefault: el('quickDefault').checked, quickShortPrompt: el('quickShortPrompt').checked,
    }),
    apiKey: el('apiKey').value.trim(), enabled: el('enabled').checked, autoTranslate: el('autoTranslate').checked,
    autoOtherChinese: el('autoOtherChinese').checked,
    workEnabled: el('workEnabled').checked, target: el('target').value, source: el('source').value,
    episodeWork: el('provider').value === 'relay' ? R.workOptions({
      enabled: el('episodeWork').checked, model: el('workModel').value,
      reasoningEffort: el('workReasoning').value, serviceTier: el('workTier').value,
      timeoutMs: Number(el('workTimeout').value) * 1000,
    }) : undefined,
  };
}
function setBusy(value) {
  busy = value; el('fields').disabled = value;
  if (!value) providerVisibility();
}
el('provider').addEventListener('change', providerVisibility);
el('translationMode').addEventListener('change', providerVisibility);
el('workEnabled').addEventListener('change', providerVisibility);
el('episodeWork').addEventListener('change', providerVisibility);
function renderModelStatus() {
  const node = el('modelStatus');
  node.hidden = !modelMessage;
  node.textContent = modelMessage ? t(modelMessage.text) : '';
  node.dataset.error = String(modelMessage?.error === true);
  const hint = el('modelChoice').options[0];
  if (hint) hint.textContent = t('选择模型');
}
function resetModels() {
  modelListRevision++;
  modelMessage = null;
  el('modelChoice').replaceChildren();
  el('workModelOptions').replaceChildren();
  el('modelChoice').hidden = true;
  el('modelChoiceLabel').hidden = true;
  renderModelStatus();
}
for (const id of ['baseUrl', 'apiKey', 'provider']) el(id).addEventListener('input', resetModels);
el('modelChoice').addEventListener('input', () => {
  if (el('modelChoice').value) el('model').value = el('modelChoice').value;
});
el('model').addEventListener('input', () => {
  const choice = el('modelChoice');
  if (!choice.hidden) {
    choice.value = el('model').value;
    if (choice.selectedIndex < 0) choice.selectedIndex = 0;
  }
});
el('loadModels').addEventListener('click', async () => {
  if (busy || modelsLoading || el('provider').value !== 'relay') return;
  resetModels();
  const revision = modelListRevision;
  try {
    const baseUrl = R.baseUrl(el('baseUrl').value);
    const apiKey = el('apiKey').value.trim();
    const saved = savedState?.config.provider === 'local' ? savedState.cloudConfig : savedState?.config;
    if (!apiKey && (!savedState?.hasKey || saved?.provider !== 'relay' ||
        new URL(saved.baseUrl).origin !== new URL(baseUrl).origin)) throw new Error('KEY_REQUIRED');
    const permission = chrome.permissions.request({ origins: [R.originPattern(baseUrl)] });
    modelsLoading = true;
    el('loadModels').disabled = true;
    modelMessage = { text: '正在获取模型列表…' };
    renderModelStatus();
    if (!await permission) throw new Error('PERMISSION_DENIED');
    if (revision !== modelListRevision) return;
    const { models } = await send(MSG.MT_LIST_MODELS, { baseUrl, apiKey });
    if (revision !== modelListRevision) return;
    if (models.length) {
      const choice = el('modelChoice');
      choice.add(new Option(t('选择模型'), ''));
      for (const model of models) {
        choice.add(new Option(model, model));
        el('workModelOptions').appendChild(new Option(model, model));
      }
      choice.value = el('model').value;
      if (choice.selectedIndex < 0) choice.selectedIndex = 0;
      choice.hidden = false;
      el('modelChoiceLabel').hidden = false;
      modelMessage = null;
    } else {
      modelMessage = { text: '接口未返回可选模型，请手动填写模型 ID。' };
    }
  } catch (err) {
    if (revision !== modelListRevision) return;
    modelMessage = { text: ['HTTP_404', 'HTTP_405', 'INVALID_MODEL_LIST'].includes(err.message)
      ? '接口未返回可选模型，请手动填写模型 ID。'
      : errors[err.message] || '无法获取模型列表，请手动填写模型 ID。', error: true };
  } finally {
    modelsLoading = false;
    el('loadModels').disabled = false;
    renderModelStatus();
  }
});
el('settings').addEventListener('input', () => {
  el('localPrepare').disabled = true;
  el('test').disabled = true;
  el('sample').hidden = true;
  status('有未保存的更改');
});
el('settings').addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  try {
    const p = payload();
    // Request permission in the click/submit gesture, before the first await.
    const origins = p.config.provider === 'local' ? [] : p.config.provider === 'relay'
      ? [R.originPattern(p.config.baseUrl)]
      : p.apiKey ? [R.originPattern(R.host(p.config, p.apiKey))]
        : ['https://api-free.deepl.com/*', 'https://api.deepl.com/*'];
    const permission = p.config.provider === 'local' ? Promise.resolve(true) : chrome.permissions.request({ origins });
    setBusy(true); status('正在保存…');
    if (!await permission) throw new Error('PERMISSION_DENIED');
    fill(await send(MSG.MT_SAVE_CONFIG, p));
    status('已保存。');
  } catch (err) { failure(err); }
  finally { setBusy(false); }
});
el('test').addEventListener('click', async () => {
  if (busy) return;
  setBusy(true); status('正在测试翻译…'); el('sample').hidden = true;
  try {
    const result = await send(MSG.MT_TEST);
    status('连接成功，字幕翻译格式校验通过。');
    el('sample').textContent = result.translations[0];
    el('sample').hidden = false;
  } catch (e) { failure(e); }
  finally { setBusy(false); }
});
el('clear').addEventListener('click', async () => {
  if (busy || !savedState?.hasKey) return;
  setBusy(true);
  try {
    await send(MSG.MT_CLEAR_KEY);
    fill(await send(MSG.MT_GET_CONFIG));
    el('sample').hidden = true;
    status('密钥已删除，翻译已关闭。');
  } catch (e) { failure(e); }
  finally { setBusy(false); }
});
send(MSG.MT_GET_CONFIG).then(state => {
  fill(state); el('fields').disabled = false;
  if (new URL(location.href).searchParams.get('target') === 'ja-JP') {
    el('target').value = 'ja-JP';
    el('localPrepare').disabled = true;
    el('test').disabled = true;
    status('日文目标已选，尚未保存或开始翻译。'); return;
  }
  status(state.config.provider === 'local' ? 'Local settings loaded. Prepare the engine before translating.' :
    state.hasKey ? (state.authorized ? '设置已载入。' : '服务地址需要重新授权。') : '尚未配置翻译服务。');
}).catch(failure);
