// Only the unprivileged, player-facing half runs on the video site.
const postNative=BetterEvents.postMessage.bind(BetterEvents);
const pageId=crypto.randomUUID();
const notify=(kind,fields={})=>postNative(JSON.stringify({type:'extension',pageId,kind,...fields}));
const subscribers=[],callbacks=new Map(),channels=new Map();
function eventList(){
  const listeners=new Set();
  return {addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f),
    emit:v=>listeners.forEach(f=>f(v))};
}
const chrome={runtime:{
  id:'bettersubs',getManifest:()=>({version:'2.7.0.46',background:{service_worker:'background-worker.js'}}),
  getURL:path=>location.origin+'/__better_subs__/'+path,
  onMessage:{addListener:f=>subscribers.push(f)},
  sendMessage(msg,cb){
    const id=crypto.randomUUID();
    const p=new Promise(resolve=>{
      const timer=setTimeout(()=>{callbacks.delete(id);resolve({ok:false,error:'TIMEOUT_UNKNOWN'});},310000);
      callbacks.set(id,result=>{clearTimeout(timer);resolve(result);});
      notify('request',{id,msg});
    });
    return cb?p.then(cb):p;
  },
  connect({name}){
    const id=crypto.randomUUID();
    const port={name,onMessage:eventList(),onDisconnect:eventList(),
      postMessage:msg=>notify('send',{id,msg}),
      disconnect(){if(channels.delete(id)){notify('end',{id});port.onDisconnect.emit();}}};
    channels.set(id,port);
    notify('connect',{id,name});
    return port;
  }
}};
let actions={},state=()=>({});
function attachActions(map,read){actions=map;state=read;}
window.BetterMobile=m=>{
  if(m.pageId!==pageId)return;
  const {kind,id,msg}=m;
  if(kind==='response'){callbacks.get(id)?.(msg);callbacks.delete(id);}
  if(kind==='send') channels.get(id)?.onMessage.emit(msg);
  if(kind==='end'){channels.get(id)?.onDisconnect.emit();channels.delete(id);}
  if(kind==='action' && Object.hasOwn(actions,msg)) actions[msg]();
  if(kind==='tab'){
    const sender={id:chrome.runtime.id,url:chrome.runtime.getURL('background-worker.js')};
    let done=false,wait=false;
    const respond=value=>{if(!done)notify('answer',{id,msg:value});done=true;};
    for(const fn of subscribers) if(fn(msg,sender,respond)===true)wait=true;
    if(!wait)respond(null);
  }
};
notify('hello');
let previous='';
setInterval(()=>{
  const value={...state(),status:document.documentElement.getAttribute('data-cr-jp-status')};
  const key=JSON.stringify(value);
  if(previous!==key){previous=key;notify('state',{value});}
},400);
document.addEventListener('click',async e=>{
  const a=e.target.closest?.('a[download]');
  if(!a || !a.href.startsWith('blob:') || !/\.(?:srt|vtt|ass|txt|csv|json)$/i.test(a.download))return;
  e.preventDefault();
  const file=await (await fetch(a.href)).blob();
  if(file.size<=8388608)notify('export',{filename:a.download,text:await file.text()});
},true);
