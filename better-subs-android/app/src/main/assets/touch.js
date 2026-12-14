function touchPlayer(host,video,post){
  const layer=document.createElement('div');
  layer.id='bs-touch';
  const root=layer.attachShadow({mode:'open'});
  const button=(id,label,icon)=>`<button id="${id}" aria-label="${label}" title="${label}">${icons[icon]}</button>`;
  root.innerHTML=`<style>
    :host { all:initial; position:absolute; inset:0; z-index:2147483645; pointer-events:none;
      color:white; font:600 13px system-ui,sans-serif; font-variant-numeric:tabular-nums;
      user-select:none; -webkit-tap-highlight-color:transparent; direction:ltr; }
    [hidden]{display:none!important}
    #panel {position:absolute;inset:0;background:linear-gradient(#0006,transparent 32%,transparent 58%,#000b)}
    button {pointer-events:auto;touch-action:manipulation;display:grid;place-items:center;
      border:0;width:46px;height:46px;color:white;background:none;padding:0;position:relative;
      filter:drop-shadow(0 1px 3px #0008)}
    button:active{opacity:.6}
    svg {width:23px;height:23px}
    #middle {position:absolute;left:50%;top:47%;transform:translate(-50%,-50%);
      display:flex;align-items:center;gap:clamp(16px,6vw,56px)}
    #middle button,#back {background:#1010109c;border-radius:50%}
    #middle svg {width:29px;height:29px}
    #middle span {position:absolute;margin-top:3px;font:700 10px system-ui}
    #play {width:54px;height:54px}
    #play svg {fill:currentColor;width:26px;height:26px}
    #top {position:absolute;left:12px;right:5px;top:0;display:flex;align-items:center;text-shadow:0 1px 3px black}
    #time {margin-right:auto}
    #seek {pointer-events:auto;touch-action:none;position:absolute;bottom:0;height:44px;left:18px;right:18px;
      display:flex;align-items:center;cursor:pointer;--progress:0%}
    #track {height:4px;background:#ffffff61;width:100%;border-radius:4px}
    #fill {width:var(--progress);height:100%;background:#ff710d;border-radius:inherit}
    #thumb {position:absolute;left:var(--progress);background:#ff710d;width:14px;height:14px;
      border-radius:50%;transform:translateX(-50%)}
    #panel.drag #thumb {width:20px;height:20px}
    #panel.drag #middle {display:none}
    #preview {position:absolute;left:50%;top:48%;transform:translate(-50%,-50%);background:#000b;
      font-size:19px;padding:6px 12px;border-radius:6px}
    #back {position:absolute;right:8px;top:6px}
    @media (orientation:landscape){
      #top{left:54px;right:44px;top:5px} #seek{left:56px;right:56px;bottom:5px}
      #back{right:48px} #middle {top:50%} #play {width:64px;height:64px}
    }
  </style>
  <div id="panel">
    <div id="top"><span id="time"></span>${button('more','网站控件','ellipsis')}${button('full','全屏','maximize')}</div>
    <div id="middle">${button('rewind','后退 10 秒','rotate-ccw')}${button('play','播放','play')}${button('forward','前进 10 秒','rotate-cw')}</div>
    <div id="preview" hidden></div>
    <div id="seek" aria-label="播放进度" role="slider" tabindex="0" aria-valuemin="0">
      <div id="track"><div id="fill"></div></div><div id="thumb"></div>
    </div>
  </div>${button('back','返回触屏控件','x')}`;
  const $=id=>root.getElementById(id);
  for(const id of ['forward','rewind']) $(id).insertAdjacentHTML('beforeend','<span>10</span>');
  const panel=$('panel'), seek=$('seek');
  const events=new AbortController();
  const listen=(el,name,fn,capture=false)=>el.addEventListener(name,fn,{signal:events.signal,capture});
  let timer, pointer=null, target=0, original=false;
  const duration=()=>Number.isFinite(video.duration)?video.duration:0;
  const format=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
  function draw(){
    const length=duration(), now=pointer===null?video.currentTime:target;
    $('time').textContent=format(now)+' / '+(length?format(length):'--:--');
    seek.style.setProperty('--progress',`${length?Math.min(100,now/length*100):0}%`);
    seek.setAttribute('aria-valuemax',String(length));
    seek.setAttribute('aria-valuenow',String(Math.floor(now)));
    seek.setAttribute('aria-valuetext',format(now));
    $('preview').textContent=format(now);
  }
  function icon(id,label,name){
    $(id).innerHTML=icons[name];
    $(id).title=label;
    $(id).setAttribute('aria-label',label);
  }
  function show(on=true){
    clearTimeout(timer);
    panel.hidden=!on || original;
    $('back').hidden=!original;
    if(!panel.hidden && !video.paused && pointer===null) timer=setTimeout(()=>show(false),3200);
  }
  function playback(){
    if(video.paused) icon('play','播放','play');
    else icon('play','暂停','pause');
    show();
    draw();
  }
  function refresh(){
    const wide=host.hasAttribute('data-bs-screen') || document.fullscreenElement;
    if(wide) icon('full','退出全屏','minimize');
    else icon('full','全屏','maximize');
    show();
  }
  function jump(t){
    if(duration()) video.currentTime=Math.max(0,Math.min(t,duration()));
    draw();
    show();
  }
  function move(e){
    if(e.pointerId!==pointer) return;
    const box=seek.getBoundingClientRect();
    target=duration()*Math.max(0,Math.min(1,(e.clientX-box.left)/box.width));
    draw();
  }
  seek.onpointerdown=e=>{
    if(pointer!==null || !duration() || !e.isPrimary) return;
    e.preventDefault();
    pointer=e.pointerId;
    seek.setPointerCapture(pointer);
    panel.classList.add('drag');
    $('preview').hidden=false;
    show();
    move(e);
  };
  seek.onpointermove=move;
  seek.onpointerup=seek.onpointercancel=seek.onlostpointercapture=e=>{
    if(pointer!==e.pointerId) return;
    if(e.type==='pointerup') move(e);
    pointer=null;
    panel.classList.remove('drag');
    $('preview').hidden=true;
    if(e.type==='pointerup') jump(target);
    else {draw();show();}
  };
  seek.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    jump(video.currentTime+(e.key==='ArrowLeft'?-10:10));
  };
  $('play').onclick=()=>video.paused?video.play().catch(()=>show()):video.pause();
  $('forward').onclick=()=>jump(video.currentTime+10);
  $('rewind').onclick=()=>jump(video.currentTime-10);
  $('full').onclick=()=>post('screenToggle');
  $('more').onclick=$('back').onclick=()=>{
    original=!original;
    host.toggleAttribute('data-bs-original',original);
    show();
    if(original) video.dispatchEvent(new MouseEvent('mousemove',{bubbles:true}));
  };
  // Chromium may suppress the next synthetic click after a scrub.
  for(const btn of root.querySelectorAll('button')){
    let start;
    btn.onpointerdown=e=>{
      if(e.pointerType==='touch' && e.isPrimary) start=e;
    };
    btn.onpointercancel=()=>{start=null;};
    btn.onpointerup=e=>{
      if(!start || e.pointerId!==start.pointerId) return;
      const tap=Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<14;
      start=null;
      if(tap) btn.click();
    };
    btn.addEventListener('touchend',e=>e.preventDefault(),{passive:false});
  }
  for(const name of ['click','dblclick','pointerdown','pointerup','pointermove','touchstart','touchmove','touchend','keydown'])
    root.addEventListener(name,e=>e.stopPropagation());
  // Capture before desktop click-to-pause handlers without covering skip buttons or menus.
  function surface(e){
    if(!host.contains(e.target) || e.target===layer) return false;
    if(e.target.closest('button,a,input,select,[role=slider],[role=menu],[role=dialog],[contenteditable],[id^=cr-bsub-]')) return false;
    const action=e.target.closest('[role=button]');
    if(action && action!==host && action.offsetWidth<host.clientWidth*.9) return false;
    return true;
  }
  for(const name of ['click','dblclick','pointerdown','pointerup','touchstart','touchend']){
    listen(window,name,e=>{
      if(!surface(e)) return;
      e.stopImmediatePropagation();
      if(name==='click'){
        e.preventDefault();
        if(original) $('back').click();
        else show(panel.hidden);
      }
    },true);
  }
  for(const name of ['play','pause','ended']) listen(video,name,playback);
  for(const name of ['timeupdate','durationchange','loadedmetadata']) listen(video,name,draw);
  host.append(layer);
  refresh();
  playback();
  return {layer,refresh,destroy(){
    clearTimeout(timer);
    events.abort();
    host.removeAttribute('data-bs-original');
    layer.remove();
  }};
}
