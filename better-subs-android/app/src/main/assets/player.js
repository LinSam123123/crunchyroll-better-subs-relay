// Runs only on the main www.crunchyroll.com document. No translation or file APIs.
(() => {
  if (window !== top || window.BetterPlayer) return;
  const {playbackApi, createSubSuppression} = self.CRSubFix;
  const suppress = createSubSuppression({overlayId: 'bs-native-layer'});
  const send = msg => BetterEvents.postMessage(JSON.stringify(msg));
  const watch = () => location.pathname.match(/\/watch\/([a-z0-9_-]+)/i)?.[1] || '';
  const entries = new Map();
  let episode = null, video, enabled = false, request = 0, seq = 0;
  let tracks = new Map(), last = '', clock = '';
  const original = window.fetch.bind(window);
  function refresh() {
    const next = watch();
    if (episode !== next) {
      episode = next;
      request++;
      tracks.clear();
      last = '';
      setOverlay(false);
      send({type:'episode', episode});
    }
    if (!episode) return;
    const available = new Map();
    for (const item of entries.values()) {
      if (!item.ids.includes(episode)) continue;
      for (const [lang, url] of Object.entries(item.map)) {
        if (/^[\w-]{2,24}$/.test(lang) && typeof url === 'string' && /^https:\/\//i.test(url))
          available.set(lang, url);
      }
    }
    // A native HTML track can also be present without playback metadata.
    for (const t of document.querySelectorAll('video track[srclang]')) {
      if (t.src.startsWith('https:') && !available.has(t.srclang)) available.set(t.srclang,t.src);
    }
    tracks = available;
    const languages = [...tracks.keys()];
    if (languages.join() !== last) {
      last = languages.join();
      send({type:'tracks', episode, languages});
    }
  }
  function start(input) {
    const url = new URL(input?.url || input, location.href);
    const id = url.pathname.match(/\/playback\/v\d+\/([^/]+)\/web\/[^/]+\/play(?:\/|$)/)?.[1];
    if (id) return {id, n:++seq};
  }
  function capture({id,n}, data) {
    if (!data || entries.get(id)?.n > n) return;
    const map = playbackApi.subtitleMap(data);
    if (!Object.keys(map).length) return;
    entries.delete(id);
    entries.set(id, {map, n, ids:[id, ...playbackApi.audioVersions(data).map(v=>v.guid)]});
    if (entries.size > 6) entries.delete(entries.keys().next().value);
    refresh();
  }
  window.fetch = function(input, ...args) {
    const res = original(input, ...args);
    try {
      const ticket = start(input);
      if (ticket) res.then(r => r.clone().json()).then(d => capture(ticket,d)).catch(()=>{});
    } catch {}
    return res;
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method,url,...args) {
    try {
      const ticket = start(url);
      if (ticket) this.addEventListener('load', () => {
        try { capture(ticket,this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch {}
      }, {once:true});
    } catch {}
    return open.call(this,method,url,...args);
  };
  function setOverlay(on) {
    enabled = on;
    if (!on) suppress.deactivate();
    else if (video && !suppress.isActive()) suppress.activate(video);
  }
  async function load(id, lang, token) {
    const pending = ++request;
    const abort = new AbortController();
    const timeout = setTimeout(()=>abort.abort(),20000);
    try {
      const url = tracks.get(lang);
      if (id !== watch() || !url) throw Error();
      const r = await original(url,{credentials:'omit',signal:abort.signal});
      if (!r.ok || +r.headers.get('content-length') > 8388608) throw Error();
      const reader = r.body.getReader(), decoder = new TextDecoder();
      let text='', length=0;
      while (true) {
        const {value,done} = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 8388608 || request !== pending) { abort.abort(); throw Error(); }
        text += decoder.decode(value,{stream:true});
      }
      if (id === watch() && pending === request)
        send({type:'track',episode:id,lang,token,text:text+decoder.decode(),name:new URL(url).pathname.split('/').pop()});
    } catch {
      if (id === watch() && pending === request) send({type:'failed',episode:id,token});
    } finally { clearTimeout(timeout); }
  }
  window.BetterPlayer = {load,setOverlay, seek(t) { if (video) video.currentTime=t; }};
  setInterval(refresh,500);
  setInterval(()=>{
    if (episode !== watch()) refresh();
    const next = [...document.querySelectorAll('video')].sort((a,b)=>b.clientWidth-a.clientWidth)[0];
    if (next !== video) {
      if (suppress.isActive()) suppress.deactivate();
      video = next;
      if (enabled && video) suppress.activate(video);
    }
    const box = video?.getBoundingClientRect();
    const view = window.visualViewport;
    const height = view?.height || innerHeight, top = view?.offsetTop || 0;
    const visible = box && box.width && box.height && box.bottom > top && box.top < top+height;
    const value = JSON.stringify({type:'clock',episode,time:visible?video.currentTime:-1,
      bottom:visible?(box.bottom-top)/height:0, height:visible?box.height/height:0});
    if (clock !== value) BetterEvents.postMessage(clock=value);
  },90);
  refresh();
})();
