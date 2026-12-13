import test from 'node:test';
import assert from 'node:assert/strict';
import { context, load, json, background, config, savePayload } from './helpers.mjs';

function api() {
  const c = context();
  load(c, 'lib/relay.js'); load(c, 'lib/work-profiles.js');
  return c.CRSubFix.workProfiles;
}
const profile = { title: 'Synthetic Academy', aliases: 'Academy', context: 'School classmates.',
  tone: 'Natural dialogue; do not add jokes.', glossary: { Kujo: '九条', Kuze: '久世' } };
const hints = { seriesId: 'SERIES1', title: profile.title, evidence: 'structured' };
const seriesUrl = 'https://www.crunchyroll.com/series/SERIES1/academy';
const envelope = (text, protocol) => ({ ok: true, text: async () => JSON.stringify(protocol === 'responses'
  ? { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }
  : { choices: [{ finish_reason: 'stop', message: { content: text } }] }) });
function doc(nodes = [], links = []) {
  return { querySelectorAll: selector => selector.startsWith('script')
    ? nodes.map(n => ({ textContent: typeof n === 'string' ? n : JSON.stringify(n) })) : links };
}
test('work detection requires same-site routes and current episode evidence; recommendations are not guessed', () => {
  const W = api();
  assert.equal(W.route('https://evil.example/series/ABC', 'series'), '');
  assert.equal(W.route('https://www.crunchyroll.com.evil.example/series/ABC', 'series'), '');
  assert.equal(W.route('/zh-tw/series/ABC/title', 'series'), 'ABC');
  const episode = { '@type': 'TVEpisode', url: '/zh-tw/watch/ABC/title',
    partOfSeries: { url: seriesUrl, name: profile.title } };
  assert.deepEqual(json(W.detect(doc([episode]), 'https://www.crunchyroll.com/watch/ABC/title')),
    { guid: 'ABC', ...hints });
  assert.equal(W.detect(doc([episode]), 'https://www.crunchyroll.com/watch/OTHER/title').seriesId, '');
  assert.equal(W.detect(doc(['{broken'], []), 'https://www.crunchyroll.com/watch/ABC/title').seriesId, '');
  const links = [{ href: seriesUrl, textContent: 'Academy' }, { href: '/series/OTHER/x', textContent: 'Other' }];
  assert.equal(W.detect(doc([], links), 'https://www.crunchyroll.com/watch/ABC/title').seriesId, '');
  assert.equal(W.detect(doc([], links.slice(0, 1)), 'https://www.crunchyroll.com/watch/ABC/title').evidence, 'heading');
});
test('profiles and samples are bounded, schema-allowlisted, and cannot carry provider configuration', () => {
  const W = api();
  const clean = W.profile({ ...profile, apiKey: 'private', baseUrl: 'evil', key: 'forged' });
  assert.deepEqual(json(clean), profile);
  for (const patch of [{ title: '' }, { context: 'x'.repeat(1501) }, { glossary: [] },
    { glossary: { A: null } }, { glossary: Object.fromEntries(Array.from({ length: 101 }, (_, i) => [i, 'value'])) }]) {
    assert.throws(() => W.profile({ ...profile, ...patch }), /INVALID_WORK_PROFILE/);
  }
  const samples = W.samples(Array(100).fill('x'.repeat(1000)));
  assert.equal(samples.join('').length, 8000);
  assert.ok(samples.length <= 80);
});
async function setup(protocol = 'chat-completions', customFetcher) {
  const network = [];
  const app = background({ fetcher: async (url, init) => {
    const body = JSON.parse(init.body), input = JSON.parse(body.input || body.messages[1].content);
    network.push({ url, body, input });
    if (customFetcher) return customFetcher(url, init, input);
    return envelope(JSON.stringify(input.task === 'anime-profile' ? profile
      : { items: input.items.map(i => ({ id: i.id, text: 'Translated' })) }), protocol);
  } });
  await app.send('MT_SAVE_CONFIG', savePayload({ config: { ...config, protocol, glossary: { Kujo: 'wrong', Hello: '你好' } } }));
  const opened = [];
  let currentGuid = 'ABC';
  app.ctx.chrome.tabs.create = async p => { opened.push(p); return { id: 7 }; };
  app.ctx.chrome.tabs.sendMessage = async (_id, msg) => msg.type === 'WORK_PAGE_CHECK'
    ? { guid: currentGuid, url: `https://www.crunchyroll.com/watch/${currentGuid}/title` } : undefined;
  const result = await app.send('WORK_OPEN', { guid: 'ABC', workHint: hints, samples: ['Hello Kujo', 'Hello Kuze'] }, app.content);
  assert.equal(result.ok, true);
  const snapshot = new URL(opened[0].url).searchParams.get('snapshot');
  return { app, snapshot, network, changePage: id => { currentGuid = id; } };
}
const save = (w, extra = {}) => w.app.send('WORK_SAVE', {
  snapshot: w.snapshot, profile, seriesUrl, enabled: true, ...extra,
});
const request = (w, token = '', extra = {}) => ({
  texts: ['Hello'], source: 'en-US', target: 'zh-CN', provider: 'relay',
  configTag: w.app.local.mtConfigTag, workHint: hints, workToken: token, ...extra,
});
test('episode analysis chooses its own model and reuses only current-episode context', async () => {
  let analysisCalls = 0;
  const w = await setup('responses', async (_url, _init, input) => {
    if (input.task === 'anime-episode-context') {
      analysisCalls++;
      return envelope(JSON.stringify({ context: input.subtitle_samples[0], tone: '',
        glossary: { Kujo: 'old', Invented: 'discard' } }), 'responses');
    }
    return envelope('{"items":[{"id":"0","text":"Translated"}]}', 'responses');
  });
  await save(w);
  const configResult = await w.app.send('MT_SAVE_CONFIG', savePayload({
    apiKey: '', workEnabled: true, config: { ...config, protocol: 'responses', reasoningEffort: 'high' },
    episodeWork: { enabled: true, model: 'analysis-model', reasoningEffort: 'low', serviceTier: 'priority', timeoutMs: 2000 },
  }));
  assert.equal(configResult.ok, true);
  const get = (guid, sample, extra) => w.app.send('WORK_CONTEXT', {
    guid, source: 'en-US', target: 'zh-CN', workHint: hints, configTag: w.app.local.mtConfigTag,
    episodeSamples: [sample], ...extra,
  }, w.app.content);
  const [first, same] = await Promise.all([get('ABC', 'First meeting Kujo'), get('ABC', 'First meeting Kujo')]);
  assert.equal(first.episodeStatus, 'ready');
  assert.equal(same.token, first.token);
  assert.equal(analysisCalls, 1);
  assert.equal(w.network[0].body.model, 'analysis-model');
  assert.deepEqual(w.network[0].body.reasoning, { effort: 'low' });
  assert.equal(w.network[0].body.service_tier, 'priority');
  assert.equal((await w.app.send('MT_TRANSLATE', request(w, first.token), w.app.content)).ok, true);
  assert.equal(w.network[1].body.model, config.model);
  assert.deepEqual(w.network[1].body.reasoning, { effort: 'high' });
  assert.equal(w.network[1].body.service_tier, undefined);
  assert.equal(w.network[1].input.work_context.context, 'First meeting Kujo');
  assert.equal(w.network[1].input.work_context.episode_analysis, true);
  assert.deepEqual(w.network[1].input.work_context.suggested_terms, { Kujo: 'old' });
  assert.equal(w.network[1].input.glossary.Kujo, profile.glossary.Kujo);
  assert.equal(w.network[1].input.glossary.Invented, undefined);
  w.changePage('NEXT');
  const next = await get('NEXT', 'A different scene');
  assert.notEqual(next.token, first.token);
  assert.equal((await w.app.send('MT_TRANSLATE', request(w, first.token), w.app.content)).error, 'WORK_CHANGED');
  assert.equal((await w.app.send('MT_TRANSLATE', request(w, next.token), w.app.content)).ok, true);
  assert.equal(w.network.at(-1).input.work_context.context, 'A different scene');
  assert.equal(analysisCalls, 2);
});
test('confirming the new episode background keeps the series profile for other episodes', async () => {
  const w = await setup();
  const previous = await save(w);
  const original = previous.profiles[0];
  const p = { snapshot: w.snapshot, profile: { ...profile, context: 'Current festival' }, enabled: true, episodeOnly: true };
  assert.equal((await w.app.send('WORK_SAVE', { ...p, key: original.key, revision: original.revision })).error, 'INVALID_WORK_PROFILE');
  const saved = await w.app.send('WORK_SAVE', p);
  assert.equal(saved.ok, true);
  assert.notEqual(saved.selected, original.key);
  assert.equal(saved.profiles.find(r => r.key === original.key).context, profile.context);
  assert.equal(saved.profiles.find(r => r.key === saved.selected).episodeGuid, 'ABC');
  w.changePage('NEXT');
  const next = await w.app.send('WORK_CONTEXT', { guid: 'NEXT', workHint: hints }, w.app.content);
  assert.equal(next.token, original.key + ':' + original.revision);
});
test('switching source back displays its cached episode analysis without another model request', async () => {
  const w = await setup('chat-completions', async (_url, _init, input) =>
    envelope(JSON.stringify({ context: input.source_language, tone: '', glossary: {} }), 'chat-completions'));
  for (const source of ['en-US', 'de-DE', 'en-US']) {
    const config = await w.app.send('MT_SAVE_CONFIG', savePayload({ apiKey: '', source, workEnabled: true,
      episodeWork: { enabled: true } }));
    assert.equal(config.ok, true);
    const result = await w.app.send('WORK_CONTEXT', { guid: 'ABC', source, target: 'zh-CN', workHint: hints,
      configTag: w.app.local.mtConfigTag, episodeSamples: ['Sample'] }, w.app.content);
    assert.equal(result.episodeStatus, 'ready');
    const review = await w.app.send('WORK_REVIEW_GET', { snapshot: w.snapshot });
    assert.equal(review.analysis.context, source);
  }
  assert.equal(w.network.length, 2);
});
test('analysis timeout falls back to confirmed terms and the master switch skips work entirely', async () => {
  const w = await setup('chat-completions', async (_url, init, input) => {
    if (input.task === 'anime-episode-context') {
      assert.equal(init.signal.aborted, false);
      throw new DOMException('Fixture timeout', 'TimeoutError');
    }
    return envelope('{"items":[{"id":"0","text":"Translated"}]}', 'chat-completions');
  });
  await save(w);
  const saveConfig = workEnabled => w.app.send('MT_SAVE_CONFIG', savePayload({ apiKey: '', workEnabled,
    episodeWork: { enabled: true, timeoutMs: 2000 } }));
  const get = extra => w.app.send('WORK_CONTEXT', {
    guid: 'ABC', source: 'en-US', target: 'zh-CN', workHint: hints, configTag: w.app.local.mtConfigTag,
    episodeSamples: ['Current scene'], ...extra,
  }, w.app.content);
  assert.equal((await saveConfig(true)).ok, true);
  const result = await get();
  assert.equal(result.episodeStatus, 'fallback');
  assert.equal(result.episodeReason, 'EPISODE_WORK_TIMEOUT');
  assert.equal(result.timeoutSeconds, 2);
  assert.deepEqual(await get(), result);
  assert.equal(w.network.length, 1);
  assert.equal((await w.app.send('MT_TRANSLATE', request(w, result.token), w.app.content)).ok, true);
  assert.equal(w.network.at(-1).input.work_context.context, '');
  assert.equal(w.network.at(-1).input.work_context.tone, '');
  assert.equal(w.network.at(-1).input.glossary.Kujo, profile.glossary.Kujo);
  assert.equal((await saveConfig(false)).ok, true);
  assert.equal((await get()).token, '');
  assert.equal((await w.app.send('MT_TRANSLATE', request(w), w.app.content)).ok, true);
  assert.equal(w.network.at(-1).input.work_context, undefined);
  assert.equal(w.network.length, 3);
});
test('opening, reading and saving work profiles never call provider; drafts are not applied before confirmation', async () => {
  const w = await setup();
  assert.equal(w.network.length, 0);
  assert.equal((await w.app.send('WORK_GET', { snapshot: w.snapshot })).selected, '');
  const draft = await w.app.send('WORK_GENERATE', { snapshot: w.snapshot, title: profile.title });
  assert.deepEqual(draft.draft, profile);
  assert.equal(w.network.length, 1);
  assert.equal(w.network[0].body.stream, false);
  assert.equal(w.app.local.mtWorkProfiles, undefined);
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'ABC', workHint: hints }, w.app.content)).token, '');
  const saved = await save(w);
  assert.equal(saved.profiles.length, 1);
  assert.equal(w.network.length, 1);
  const result = await w.app.send('WORK_CONTEXT', { guid: 'ABC', workHint: hints }, w.app.content);
  assert.ok(result.token);
  assert.ok(!JSON.stringify(result).includes('classmates'));
});
test('confirmed profile is injected only in background, merges glossary, reuses across episodes but not works or languages', async () => {
  const w = await setup();
  const saved = await save(w);
  const resolved = await w.app.send('WORK_CONTEXT', { guid: 'ABC', workHint: hints }, w.app.content);
  const result = await w.app.send('MT_TRANSLATE', request(w, resolved.token), w.app.content);
  assert.equal(result.ok, true);
  assert.equal(w.network[0].input.glossary.Kujo, '九条');
  assert.equal(w.network[0].input.glossary.Hello, '你好');
  assert.equal(w.network[0].input.work_context.title, profile.title);
  assert.ok(!JSON.stringify(w.network[0].input).includes(saved.profiles[0].key));
  const next = { ...w.app.content, url: 'https://www.crunchyroll.com/watch/NEXT/x' };
  w.changePage('NEXT');
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'NEXT', workHint: hints }, next)).token, resolved.token);
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'NEXT', workHint: { seriesId: 'OTHER' } }, next)).token, '');
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'NEXT', workHint: hints, target: 'de-DE' }, next)).token, '');
});
test('manual unknown identity is episode-bound, never automatically reused by matching title alone', async () => {
  const w = await setup();
  await save(w, { seriesUrl: '' });
  const next = { ...w.app.content, url: 'https://www.crunchyroll.com/watch/NEXT/x' };
  w.changePage('NEXT');
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'NEXT', workHint: hints }, next)).token, '');
  w.changePage('ABC');
  assert.ok((await w.app.send('WORK_CONTEXT', { guid: 'ABC', workHint: {} }, w.app.content)).token);
});
test('profile edits invalidate only their token, reject stale requests and writes, but no-op saves preserve identity', async () => {
  const w = await setup();
  let result = await save(w);
  let p = result.profiles[0];
  const tag = w.app.local.mtConfigTag;
  const oldToken = `${p.key}:${p.revision}`;
  result = await save(w, { key: p.key, revision: p.revision });
  assert.equal(result.profiles[0].revision, p.revision);
  result = await save(w, { key: p.key, revision: p.revision, profile: { ...profile, tone: 'Restrained.' } });
  assert.notEqual(result.profiles[0].revision, p.revision);
  assert.equal(w.app.local.mtConfigTag, tag);
  assert.equal((await w.app.send('MT_TRANSLATE', request(w, oldToken), w.app.content)).error, 'WORK_CHANGED');
  assert.equal((await save(w, { key: p.key, revision: p.revision })).error, 'WORK_CHANGED');
  const cache = { guid: 'ABC', key: 'test', total: 1, configTag: tag, workToken: oldToken, workHint: hints,
    action: 'save', entries: [{ index: 0, text: 'old' }] };
  assert.equal((await w.app.send('MT_PROGRESS', cache, w.app.content)).error, 'WORK_CHANGED');
  assert.equal(w.network.length, 0);
});
test('site page cannot generate, read full profiles, save/delete or turn on work assistance', async () => {
  const w = await setup();
  for (const type of ['WORK_GET', 'WORK_GENERATE', 'WORK_SAVE', 'WORK_DELETE']) {
    assert.equal((await w.app.send(type, { snapshot: w.snapshot }, w.app.content)).error, 'SENDER_NOT_ALLOWED');
  }
  assert.equal((await w.app.send('SET_PUBLIC_SETTING', { key: 'mtWorkEnabled', value: true }, w.app.content)).error, 'SETTING_NOT_ALLOWED');
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'OTHER', workHint: hints }, w.app.content)).error, 'SENDER_NOT_ALLOWED');
  assert.equal(w.network.length, 0);
  const pub = await w.app.send('PUBLIC_SETTINGS', null, w.app.content);
  assert.ok(!JSON.stringify(pub).includes(profile.title));
});
test('navigation invalidates generation and confirmation snapshots before paid requests or saves', async () => {
  const w = await setup();
  w.changePage('OTHER');
  assert.equal((await w.app.send('WORK_GENERATE', { snapshot: w.snapshot, title: profile.title })).error, 'WORK_CONTEXT_EXPIRED');
  assert.equal((await save(w)).error, 'WORK_CONTEXT_EXPIRED');
  assert.equal(w.network.length, 0);
  assert.equal(w.app.local.mtWorkProfiles, undefined);
});
test('Responses draft protocol, provider failures and malformed drafts never silently retry or save', async () => {
  const responses = await setup('responses');
  assert.equal((await responses.app.send('WORK_GENERATE', { snapshot: responses.snapshot, title: profile.title })).ok, true);
  assert.equal(responses.network[0].body.store, false);
  for (const [reply, error] of [
    [{ ok: false, status: 429 }, 'HTTP_429'],
    [envelope('not json'), 'INVALID_WORK_PROFILE'],
    [envelope(JSON.stringify({ ...profile, title: '' })), 'WORK_NOT_IDENTIFIED'],
  ]) {
    const w = await setup('chat-completions', async () => reply);
    assert.equal((await w.app.send('WORK_GENERATE', { snapshot: w.snapshot, title: '' })).error, error);
    assert.equal(w.network.length, 1);
    assert.equal(w.app.local.mtWorkProfiles, undefined);
  }
});
test('disabling assistance removes context without deleting profiles; deleting removes bindings without spending', async () => {
  const w = await setup();
  const saved = await save(w);
  const p = saved.profiles[0];
  await save(w, { key: p.key, revision: p.revision, enabled: false });
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'ABC', workHint: hints }, w.app.content)).token, '');
  assert.equal((await w.app.send('MT_TRANSLATE', request(w), w.app.content)).ok, true);
  assert.equal(w.network[0].input.work_context, undefined);
  assert.equal(w.app.local.mtWorkProfiles.profiles.length, 1);
  const removed = await w.app.send('WORK_DELETE', { key: p.key, revision: p.revision });
  assert.equal(removed.profiles.length, 0);
  assert.deepEqual(w.app.local.mtWorkProfiles.bindings, {});
  assert.equal(w.network.length, 1);
});
test('profile changed during a batch rejects old in-flight output instead of mixing revisions', async () => {
  let change;
  const w = await setup('chat-completions', async (_url, _init, input) => {
    change();
    return envelope(JSON.stringify({ items: input.items.map(i => ({ id: i.id, text: 'Old profile output' })) }));
  });
  const saved = await save(w);
  const p = saved.profiles[0];
  change = () => { w.app.local.mtWorkProfiles.profiles[0].revision = 'new-revision'; };
  const result = await w.app.send('MT_TRANSLATE', request(w, `${p.key}:${p.revision}`), w.app.content);
  assert.equal(result.error, 'WORK_CHANGED');
  assert.equal(result.translations, undefined);
  assert.equal(w.network.length, 1);
});
test('both translation protocols carry context in data, not instructions, for batch and stream', () => {
  const ctx = context();
  load(ctx, 'lib/relay.js'); load(ctx, 'lib/relay-stream.js');
  for (const protocol of ['chat-completions', 'responses']) {
    for (const streaming of [false, true]) {
      const cfg = { ...config, protocol, workContext: profile };
      const body = streaming
        ? ctx.CRSubFix.relayStream.body(cfg, [{ id: '0', text: 'Hello' }], 'en-US', 'zh-CN')
        : ctx.CRSubFix.relay.body(cfg, ['Hello'], 'en-US', 'zh-CN');
      const input = JSON.parse(body.input || body.messages[1].content);
      assert.deepEqual(input.work_context, profile);
      assert.ok(!(body.instructions || body.messages[0].content).includes(profile.title));
    }
  }
});
test('pending generation excludes translation and duplicate generation on the same tab', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const w = await setup('chat-completions', async () => {
    await gate;
    return envelope(JSON.stringify(profile));
  });
  const running = w.app.send('WORK_GENERATE', { snapshot: w.snapshot, title: profile.title });
  while (!w.network.length) await new Promise(r => setTimeout(r, 1));
  assert.equal((await w.app.send('MT_TRANSLATE', request(w), w.app.content)).error, 'BUSY');
  assert.equal((await w.app.send('WORK_GENERATE', { snapshot: w.snapshot, title: profile.title })).error, 'BUSY');
  assert.equal(w.network.length, 1);
  release();
  assert.equal((await running).ok, true);
});
test('correcting current series association removes the old mapping rather than leaking context to that series', async () => {
  const w = await setup();
  const saved = await save(w), p = saved.profiles[0];
  await save(w, { key: p.key, revision: p.revision, seriesUrl: 'https://www.crunchyroll.com/series/CORRECTED/title' });
  const next = { ...w.app.content, url: 'https://www.crunchyroll.com/watch/NEXT/x' };
  w.changePage('NEXT');
  assert.equal((await w.app.send('WORK_CONTEXT', { guid: 'NEXT', workHint: hints }, next)).token, '');
  const correct = await w.app.send('WORK_CONTEXT', { guid: 'NEXT', workHint: { seriesId: 'CORRECTED' } }, next);
  assert.equal(correct.token, `${p.key}:${p.revision}`);
});
