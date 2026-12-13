(function () {
  'use strict';
  const text = (v, n = 200) => typeof v === 'string' ? v.trim().slice(0, n) : '';
  const number = v => /^\d{1,4}$/.test(String(v ?? '')) ? Number(v) : null;
  function detect(doc, url) {
    const W = self.CRSubFix.workProfiles;
    const page = W.pageEvidence(doc, url);
    const hint = W.detect(doc, url, page), records = [];
    for (const node of page.episodes) {
      const episode = number(node.episodeNumber);
      if (episode > 0) {
        const series = node.partOfSeries || node.partOfSeason?.partOfSeries || {};
        const names = [series.alternateName].flat().filter(n => typeof n === 'string');
        records.push({ episode, season: number(node.partOfSeason?.seasonNumber),
          episodeTitle: text(node.name), englishTitle: names.find(n => /^[\x20-\x7e]+$/.test(n)) ||
            (/^[\x20-\x7e]+$/.test(series.name || '') ? text(series.name) : ''),
          aliases: names.slice(0, 6).map(n => text(n)).filter(Boolean) });
      }
    }
    const identities = new Set(records.map(r => `${r.season}:${r.episode}`));
    let data = identities.size === 1 ? records[0] : {};
    if (!records.length && !page.stale && hint.guid) {
      const [first] = page.numbers;
      if (first && page.numbers.every(n => n.season === first.season && n.episode === first.episode)) data = first;
    }
    const pageLanguage = self.CRSubFix.searchNames?.locale(doc.documentElement?.lang, url) || text(doc.documentElement?.lang, 30);
    return { ...hint, ...data, ...(page.stale ? { metadataPending: true } : {}), pageLanguage,
      episode: data.episode ?? null, season: data.season ?? null };
  }
  function validate(value, guid) {
    const base = self.CRSubFix.workProfiles.hint(value, guid);
    return { ...base, pageLanguage: text(value?.pageLanguage, 30), englishTitle: text(value?.englishTitle), episodeTitle: text(value?.episodeTitle),
      episode: number(value?.episode), season: number(value?.season),
      aliases: Array.isArray(value?.aliases) ? value.aliases.slice(0, 6).map(v => text(v)).filter(Boolean) : [] };
  }
  function reconcile(current, saved) {
    if (!saved || saved.guid !== current.guid || current.seriesId && saved.seriesId && current.seriesId !== saved.seriesId) return current;
    const sameTitle = !current.title || current.title === saved.title;
    const baseline = saved.pageIdentity, stable = baseline && baseline.seriesId === current.seriesId && baseline.title === current.title;
    if (current.title && !current.seriesId && current.evidence === 'structured' && current.title !== saved.title && !stable) return current;
    return { ...saved, ...current, seriesId: current.seriesId || saved.seriesId || '', title: stable && saved.title || current.title || saved.title || '',
      englishTitle: stable && saved.englishTitle || current.englishTitle || (sameTitle ? saved.englishTitle : '') || '',
      episodeTitle: current.episodeTitle || saved.episodeTitle || '',
      season: stable && baseline.season === current.season ? saved.season ?? current.season : current.season ?? saved.season ?? null,
      episode: stable && baseline.episode === current.episode ? saved.episode ?? current.episode : current.episode ?? saved.episode ?? null,
      aliases: current.aliases?.length ? current.aliases : sameTitle ? saved.aliases || [] : [] };
  }
  const ready = value => !!value?.seriesId && value.season > 0 && value.episode > 0;
  async function wait(doc, getUrl, guid, { timeoutMs = 30000, intervalMs = 250,
    now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), accept = ready } = {}) {
    const end = now() + timeoutMs;
    for (;;) {
      const url = getUrl();
      if (self.CRSubFix.workProfiles.route(url, 'watch') !== guid) return null;
      const metadata = detect(doc, url);
      if (accept(metadata) || now() >= end) return metadata;
      await sleep(intervalMs);
    }
  }
  self.CRSubFix.episodeMetadata = { detect, validate, reconcile, ready, wait };
})();
