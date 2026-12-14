const watch=()=>/\/watch\/[^/]+/.test(location.pathname);
const post=(type,fields={})=>BetterEvents.postMessage(JSON.stringify({type,...fields}));
let host, video, ui, visible=false, wide=false;
const style=document.createElement('style');
style.textContent=`
  html[data-bs-watch],html[data-bs-watch] body {
    width:100%!important; min-width:0!important; max-width:100%!important;
    overflow-x:clip!important; overscroll-behavior-x:none;
  }
  [data-bs-wrap] { min-width:0!important; max-width:100%!important; box-sizing:border-box!important }
  [data-bs-player] {
    isolation:isolate; background:#000; overflow:hidden!important;
    min-width:0!important; min-height:0!important; max-height:none!important;
    padding:0!important; box-sizing:border-box!important; touch-action:pan-y;
  }
  [data-bs-player]:not([data-bs-screen]):not(:fullscreen) {
    width:100%!important; max-width:100%!important; height:auto!important;
    aspect-ratio:16/9!important;
  }
  [data-bs-relative] { position:relative!important }
  [data-bs-frame], [data-bs-player] video {
    position:absolute!important; inset:0!important; width:100%!important; height:100%!important;
    margin:0!important; padding:0!important; box-sizing:border-box!important;
    max-width:none!important; max-height:none!important; min-width:0!important; min-height:0!important;
    transform:none!important; translate:none!important;
  }
  [data-bs-player] video, video:fullscreen {object-fit:contain!important;object-position:50% 50%!important}
  html[data-bs-wide],html[data-bs-wide] body { overflow:hidden!important }
  html[data-bs-wide] [data-bs-wrap],html[data-bs-wide] {
    transform:none!important;translate:none!important;filter:none!important;backdrop-filter:none!important;
    perspective:none!important;contain:none!important;container-type:normal!important;
    will-change:auto!important;clip-path:none!important;z-index:auto!important;isolation:auto!important;
  }
  [data-bs-screen], [data-bs-player]:fullscreen {
    position:fixed!important; inset:0!important; width:100vw!important; height:100vh!important;
    max-width:none!important; margin:0!important; border:none!important; transform:none!important;
    translate:none!important; z-index:2147483647!important; touch-action:none;
  }
  [data-bs-player]:not([data-bs-original]) [data-bs-desktop] {display:none!important}
  [data-bs-original] [data-bs-row] {max-width:100%!important;overflow-x:auto!important;touch-action:pan-x}
  [data-bs-original] [data-bs-row] button {flex-shrink:0!important}
`;
function updateVisible(next){
  if(next===visible) return;
  visible=next;
  post('playerVisible',{visible});
}
function resetX(){
  if(!watch()) return;
  if(scrollX) window.scrollTo({left:0,top:scrollY,behavior:'instant'});
  for(let p=host?.parentElement;p;p=p.parentElement) if(p.scrollLeft) p.scrollLeft=0;
}
function setWide(on){
  wide=on;
  document.documentElement.toggleAttribute('data-bs-wide',on);
  host?.toggleAttribute('data-bs-screen',on);
  ui?.refresh();
  resetX();
}
function unmount(){
  if(wide){
    setWide(false);
    post('screenClosed');
  }
  updateVisible(false);
  ui?.destroy();
  for(const attr of ['player','relative','frame','wrap','desktop','row']){
    const key='data-bs-'+attr;
    for(const el of document.querySelectorAll(`[${key}]`)) el.removeAttribute(key);
  }
  host=video=ui=null;
}
function container(v){
  const rect=v.getBoundingClientRect();
  let player=v.parentElement;
  // Keep sibling controls, but stop before the episode details.
  for(let p=player.parentElement;p && p!==document.body;p=p.parentElement){
    const box=p.getBoundingClientRect();
    if(box.height>rect.height+60 || p.querySelector('h1,h2,article')) break;
    player=p;
    if(p.querySelector('button:not([id^="cr-"])')) break;
  }
  return player;
}
function desktopControls(){
  const buttons=host.querySelectorAll('button');
  const speed=[...buttons].find(b=>/^\d+(\.\d+)?x$/.test(b.textContent.trim()));
  for(let p=speed?.parentElement;p && p!==host && !p.contains(video);p=p.parentElement){
    if(p.querySelectorAll('button').length<4) continue;
    p.toggleAttribute('data-bs-row',true);
    p.toggleAttribute('data-bs-desktop',true);
    break;
  }
  const sliders=host.querySelectorAll('[role=slider],input[type=range],[class*="seekbar" i],[class*="progress-bar" i]');
  for(const el of sliders){
    if(!el.contains(video) && el.offsetWidth>host.clientWidth/2) el.toggleAttribute('data-bs-desktop',true);
  }
}
function sync(){
  if(!document.body) return;
  const active=watch();
  document.documentElement.toggleAttribute('data-bs-watch',active);
  if(!active){ if(host) unmount(); return; }
  if(!style.isConnected) document.head.append(style);
  if(host && (!host.isConnected || !host.contains(video) || !ui.layer.isConnected)) unmount();
  if(!host){
    const next=[...document.querySelectorAll('video')].filter(v=>v.clientWidth>120 && v.clientHeight>64)
      .sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
    if(!next || next.parentElement===document.body) return;
    video=next;
    host=container(video);
    if(getComputedStyle(host).position==='static') host.setAttribute('data-bs-relative','');
    host.setAttribute('data-bs-player','');
    for(let p=video.parentElement;p!==host;p=p.parentElement) p.setAttribute('data-bs-frame','');
    for(let p=host.parentElement;p && p!==document.documentElement;p=p.parentElement) p.setAttribute('data-bs-wrap','');
    ui=touchPlayer(host,video,post);
    resetX();
  }
  desktopControls();
  const rect=video.getBoundingClientRect();
  updateVisible(rect.width>120 && rect.height>64 && rect.bottom>0 && rect.top<innerHeight);
}
function enter(){
  sync();
  if(!watch() || !host) return false;
  setWide(true);
  return true;
}
window.addEventListener('resize',()=>requestAnimationFrame(resetX));
document.addEventListener('fullscreenchange',()=>ui?.refresh());
document.addEventListener('keydown',e=>{
  if(wide && e.key==='Escape') post('screenClosed');
});
document.addEventListener('loadedmetadata',sync,true);
document.addEventListener('DOMContentLoaded',sync,{once:true});
setInterval(()=>{if(!document.hidden) sync();},500);
window.BetterScreen={enter,leave:()=>setWide(false)};
