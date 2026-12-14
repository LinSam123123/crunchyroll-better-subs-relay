'use strict';
const $=id=>document.getElementById(id);
const send=(cmd,args={})=>window.Phone?.post(JSON.stringify({cmd,...args}));
const langs={en:'英语',ja:'日语',zh:'中文',ko:'韩语',es:'西班牙语',fr:'法语',de:'德语',it:'意大利语',pt:'葡萄牙语',ru:'俄语',ar:'阿拉伯语',id:'印尼语',th:'泰语',vi:'越南语',hi:'印地语'};
for (const [code,name] of Object.entries(langs))
  for(const id of ['from','to']) $(id).add(new Option(name,code));
let prefs={engine:'local',from:'en',to:'zh',url:'',model:'',size:18,mode:'both',...JSON.parse(localStorage.prefs||'{}')};
let open=false,episode='',time=-1,bottom=0,height=0,offset=0,last='',timeline=null;
let token=0,loading=0,running=false,batch=[],cached='',hasKey=false,timeout,trackLang='',name='';
let full=true,info={};
window.fullState=value=>{
  info=value;
  const label=!info.ready?'等待播放':info.running?'翻译中':info.status==='active'?'字幕已开启':'已识别剧集';
  $('ready').textContent=label;
  if(full)$('status').textContent=label;
  for(const b of document.querySelectorAll('[data-action]'))b.disabled=!info.ready;
  document.querySelector('[data-action=translate] span').textContent=info.running?'取消翻译':info.configured?'开始翻译':'配置翻译服务';
};
for(const b of document.querySelectorAll('[data-action]'))b.onclick=()=>{
  const action=b.dataset.action;
  if(action==='translate'&&!info.configured&&!info.running){tab('options');return;}
  tab(null);
  Mobile.action(action);
};
for(const b of document.querySelectorAll('[data-page]'))b.onclick=()=>Mobile.openPage(b.dataset.page);
window.closePanel=()=>tab(null);
window.showPage=file=>tab(file==='translation.html'?'options':'sub',true);
$('edition').onchange=()=>send('edition',{full:$('edition').value==='full'});
function note(text){
  $('feedback').hidden=!text;
  $('feedback').textContent=text;
  if (!open && text) $('status').textContent=text;
}
function tab(which,frame=false){
  if(full&&which==='options'&&!frame){Mobile.openPage('translation.html');return;}
  open=!!which;
  document.querySelector('main').hidden=!open;
  $('close').hidden=!open;
  $('link').hidden=$('quick').hidden=$('maximize').hidden=open;
  for(const btn of document.querySelectorAll('[data-tab]')){
    $(btn.dataset.tab).hidden=btn.dataset.tab!==which || frame || full&&which==='sub';
    btn.classList.toggle('selected',btn.dataset.tab===which);
  }
  $('pages').hidden=!frame;
  $('full').hidden=!full||which!=='sub'||frame;
  if(!open) {document.activeElement?.blur();$('key').value='';}
  scrollTo(0,0);
  send('expand',{on:open});
  paint();
}
function settings(){
  for(const id of ['engine','url','model','from','to','size']) $(id).value=prefs[id];
  $('key').value='';
  $('key').placeholder=hasKey?'已保存 · 留空沿用':'输入 API Key';
  $('remove').disabled=!hasKey;
  $('engine').onchange();
}
function draw(){
  const text=time<0||!timeline?'':timeline.at(time-offset/1000,prefs.mode);
  const gap=1-Math.min(1,bottom)+Math.min(1,height)*0.07;
  const sig=JSON.stringify([text,gap,prefs.size]);
  if(sig===last) return;
  last=sig;
  send('caption',{text,size:prefs.size,gap});
}
function paint(){
  if(full){window.fullState(info);return;}
  const n=timeline?.cues.length||0,done=timeline?Object.keys(timeline.translated).length:0;
  $('filename').textContent=n?`${name} · ${n} 条`:'ASS / SSA / SRT / VTT';
  $('status').textContent=n?`${running?'翻译中 ':''}${done} / ${n} · ${prefs.mode==='off'?'已关闭':name}`:
    $('tracks').value?'已找到官方字幕':'选择字幕';
  $('language').textContent=`${langs[prefs.from]} → ${langs[prefs.to]}`;
  $('engineName').textContent=(prefs.engine==='local'?'本地':'中转')+(n?` · ${done}/${n}`:'');
  document.querySelector('progress').value=n?done/n:0;
  $('translate').disabled=!n || n===done;
  $('translate').querySelector('span').textContent=running?'暂停翻译':!n?'开始翻译':done===n?'翻译完成':done?'继续翻译':'开始翻译';
  $('translate').querySelector('img').src=`icons/${running?'pause':'languages'}.svg`;
  $('export').disabled=!n;
  $('points').textContent=prefs.size;
  $('offset').textContent=`${offset>0?'+':''}${offset} ms`;
  for(const el of document.querySelectorAll('[data-value]')) el.classList.toggle('selected',el.dataset.value===prefs.mode);
  draw();
  if(!open) return;
  $('preview').replaceChildren();
  if(!timeline) return;
  const idx=Math.max(0,timeline.cues.findIndex(c=>c.end>time-offset/1000));
  for(let i=idx;i<Math.min(n,idx+6);i++){
    const t=timeline.cues[i].start,btn=document.createElement('button'),stamp=document.createElement('small');
    stamp.textContent=`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
    btn.append(stamp,timeline.line(i,'both'));
    btn.onclick=()=>{send('seek',{time:Math.max(0,t+offset/1000)});tab(null);};
    $('preview').append(btn);
  }
}
function stop(){
  if(running) send('cancel');
  running=false;
  token++;
  clearTimeout(timeout);
}
function overlay(){
  send('overlay',{on:!!timeline && prefs.mode!=='off'});
}
async function restore(){
  stop();
  if(!timeline) return;
  const current=timeline;
  current.translated={};
  cached='';
  const key=[prefs.engine,prefs.from,prefs.to,prefs.engine==='local'?'':[prefs.url,prefs.model],
    current.cues.map(({start,end,text})=>[start,end,text])];
  const version=token;
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(key)));
  if(version!==token) return;
  cached='bs:'+Array.from(new Uint8Array(hash)).join('.');
  current.translated=JSON.parse(localStorage.getItem(cached)||'{}');
  paint();
}
function install(m){
  let parsed;
  try {parsed=new Timeline(m.text,m.name||'');}
  catch(e){note('无法解析字幕，请检查格式、内容和编码');return;}
  timeline=parsed;
  trackLang=m.lang?.split('-')[0]||'';
  name=m.lang?'官方 · '+m.lang:m.name;
  if(Object.prototype.hasOwnProperty.call(langs,trackLang)) prefs.from=trackLang;
  if(prefs.mode==='off') prefs.mode='both';
  offset=0;
  note('');
  settings();
  overlay();
  restore();
  paint();
}
function next(){
  if(!running) return;
  try { batch=timeline.missing(prefs.engine==='local'?5:25,time-offset/1000); }
  catch(e){stop();paint();note(e.message);return;}
  if(!batch.length){stop();paint();note('本集翻译完成');return;}
  send('translate',{...prefs,token:++token,rows:batch});
  paint();
}
function tracks(languages){
  const el=$('tracks'),old=el.value;
  el.replaceChildren();
  if(!languages.length) el.add(new Option('暂无官方字幕',''));
  for(const lang of languages) el.add(new Option(`${langs[lang.split('-')[0]]||''} ${lang}`,lang));
  el.value=languages.find(l=>l===old)||languages.find(l=>l.split('-')[0]===prefs.to)||
    languages.find(l=>l.split('-')[0]===prefs.from)||languages[0]||'';
  $('load').disabled=el.disabled=!el.value;
  paint();
}
window.receive=m=>{
  switch(m.type){
    case 'extension':Mobile.packet(m);break;
    case 'service':Mobile.service(m);break;
    case 'edition':
      full=m.full;
      $('edition').value=m.pref?'full':'simple';
      if(full){stop();timeline=null;episode='';draw();}
      tab(null);
      break;
    case 'init': case 'saved':
      hasKey=m.key;
      settings();
      if(m.type==='saved') note(hasKey?'密钥已保存':'密钥已清除');
      break;
    case 'close':tab(null);break;
    case 'error':case 'notice':note(m.text);break;
    case 'clock':
      if(m.episode!==undefined && m.episode!==episode) return;
      ({time,bottom,height}=m);
      draw();
      break;
    case 'episode':
      if(episode===m.episode) return;
      episode=m.episode;
      stop();
      loading++;
      timeline=null;
      time=-1;
      note('');
      overlay();
      tracks([]);
      break;
    case 'tracks':if(m.episode===episode) tracks(m.languages);break;
    case 'failed':case 'track':
      if(m.episode!==episode || m.token!==loading) return;
      clearTimeout(timeout);
      if(m.type==='failed') note('字幕获取失败，请刷新或导入本地字幕');
      else install(m);
      break;
    case 'file': loading++;install(m);break;
    case 'failure':case 'result':
      if(m.token!==token || !running) return;
      try{
        if(m.type==='failure') throw Error(m.text);
        timeline.accept(batch,m.rows);
      }catch(e){stop();paint();note(e.message);return;}
      try{
        if(cached) localStorage.setItem(cached,JSON.stringify(timeline.translated));
      }catch{note('缓存空间不足，进度仅在本次播放中保留');}
      next();
  }
};
for(const e of document.querySelectorAll('[data-tab]')) e.onclick=()=>tab(e.dataset.tab);
for(const e of document.querySelectorAll('[data-value]')) e.onclick=()=>{
  prefs.mode=e.dataset.value;
  persist();overlay();paint();
};
function persist(){try{localStorage.prefs=JSON.stringify(prefs);}catch{note('空间不足，请清除翻译缓存');}}
$('toggle').onclick=()=>tab(open?null:'sub');
$('quick').onclick=()=>tab('options');
$('maximize').onclick=()=>send('fullscreen');
$('close').onclick=()=>tab(null);
$('link').onclick=()=>tab('source');
$('go').onclick=()=>send('open',{url:$('address').value});
$('home').onclick=()=>send('open');
$('refresh').onclick=()=>send('refresh');
$('video').onclick=()=>send('video');
$('import').onclick=()=>send('subtitle');
$('export').onclick=()=>send('export',{text:timeline.srt(prefs.mode,offset)});
$('load').onclick=()=>{
  const id=++loading;
  send('load',{episode,lang:$('tracks').value,token:id});
  note('正在获取官方字幕…');
  clearTimeout(timeout);
  timeout=setTimeout(()=>{if(id===loading) note('获取超时，请刷新播放页');},22000);
};
$('minus').onclick=()=>{offset-=100;paint();};
$('plus').onclick=()=>{offset+=100;paint();};
$('offset').onclick=()=>{offset=0;paint();};
$('size').oninput=()=>{prefs.size=+$('size').value;persist();paint();};
$('translate').onclick=()=>{
  if(running){stop();paint();note('已暂停，已完成的译文保留');return;}
  if(prefs.from===prefs.to){note('原文与译文相同，请直接观看或切换语言');return;}
  if(!cached){note('正在读取缓存，请稍后再试');return;}
  if(prefs.engine==='relay' && !hasKey){tab('options');note('请先保存 API Key');return;}
  if(prefs.mode==='original'||prefs.mode==='off') prefs.mode='both';
  overlay();
  running=true;
  note(prefs.engine==='local'?'本地翻译中，首次需下载模型…':'正在分批翻译…');
  next();
};
$('engine').onchange=()=>{
  const cloud=$('engine').value==='relay';
  $('relay').hidden=!cloud;
  $('hint').textContent=cloud?'点击翻译后，字幕文本将发送至所填接口，可能产生费用。':'首次翻译需要联网下载语言模型。';
};
$('save').onclick=()=>{
  const next={...prefs};
  for(const id of ['from','to','engine','url','model']) next[id]=$(id).value.trim();
  const key=$('key').value.trim();
  if(next.engine==='relay'){
    try{
      const url=new URL(next.url);
      if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!next.model) throw Error();
    }catch{note('请填写有效的 HTTPS 接口地址和模型');return;}
    if(!key && (!hasKey || next.url!==prefs.url)){note('请为此地址填写 API Key');return;}
    if(key) send('key',{url:next.url,key});
  }else {next.url=prefs.url;next.model=prefs.model;}
  prefs=next;
  persist();settings();restore();tab('sub');note('设置已保存');
};
$('remove').onclick=()=>{stop();send('key',{key:'',url:''});paint();};
$('clear').onclick=()=>{
  stop();
  for(const k of Object.keys(localStorage)) if(k.startsWith('bs:')) localStorage.removeItem(k);
  restore();paint();note('翻译缓存已清除');
};
settings();tracks([]);tab(null);
