'use strict';
window.Mobile=(()=>{
  const base=new URL('./extension/',location.href);
  const extID='bettersubs';
  const post=(cmd,fields={})=>window.Phone?.post(JSON.stringify({cmd,...fields}));
  const copy=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
  const event=()=>{
    const handlers=new Set();
    return {addListener:f=>handlers.add(f),removeListener:f=>handlers.delete(f),
      emit(...args){return [...handlers].map(f=>f(...args));}};
  };
  const changes=event(),messages=event(),connections=event(),removed=event();
  const db=new Promise((resolve,reject)=>{
    const req=indexedDB.open('better-subs-android',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('local');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  const privateKeys=new Set(['mtApiKey','subtitleAssistKey','jimakuApiKey','assrtApiKey','subdlApiKey']);
  function area(name){
    const values=new Map();
    let tail=name==='session'?Promise.resolve():db.then(store=>new Promise((resolve,reject)=>{
      const req=store.transaction('local').objectStore('local').openCursor();
      req.onsuccess=()=>{
        const row=req.result;
        if(!row){resolve();return;}
        let value=row.value;
        if(privateKeys.has(row.key))value=window.Phone?.unseal(row.key,value)||'';
        values.set(row.key,value);
        row.continue();
      };
      req.onerror=()=>reject(req.error);
    }));
    function update(entries,cb){
      const op=tail.then(async()=>{
        const diff={};
        if(name==='local'){
          const store=await db;
          const encoded=entries.map(([k,v])=>{
            if(!privateKeys.has(k)||v===undefined)return [k,v];
            const data=window.Phone?.seal(k,v);
            if(!data)throw Error('SECURE_STORAGE_UNAVAILABLE');
            return [k,data];
          });
          await new Promise((resolve,reject)=>{
            const tx=store.transaction('local','readwrite');
            tx.oncomplete=resolve;
            tx.onabort=()=>reject(tx.error);
            const bucket=tx.objectStore('local');
            for(const [k,v] of encoded) v===undefined?bucket.delete(k):bucket.put(v,k);
          });
        }
        for(const [k,v] of entries){
          if(values.get(k)===v)continue;
          diff[k]={oldValue:values.get(k),newValue:v};
          v===undefined?values.delete(k):values.set(k,v);
        }
        if(Object.keys(diff).length)queueMicrotask(()=>changes.emit(diff,name));
      });
      tail=op.catch(()=>{});
      if(cb)op.then(()=>cb());
      return op;
    }
    return {async setAccessLevel(){},
      async get(query,cb){
        await tail;
        const keys=query==null?[...values.keys()]:typeof query==='string'?[query]:Array.isArray(query)?query:Object.keys(query);
        const result=copy(Object.fromEntries(keys.map(k=>[k,values.has(k)?values.get(k):query?.[k]])));
        cb?.(result);return result;
      },
      set:(obj,cb)=>update(Object.entries(copy(obj)),cb),
      remove:(keys,cb)=>update([keys].flat().map(k=>[k,undefined]),cb)
    };
  }
  const storage={local:area('local'),session:area('session'),onChanged:changes};
  const granted=()=>new Set(JSON.parse(localStorage.mobileHosts||'[]'));
  const permissions={onRemoved:event(),
    async contains({origins}){return origins.every(o=>granted().has(o));},
    async request({origins}){
      const hosts=granted();
      for(const origin of origins){
        if(!/^https:\/\/(?:\*\.)?[\w.-]+\/\*$/.test(origin) &&
          !/^http:\/\/(?:localhost|127\.0\.0\.1|\*\.assrt\.net)\/\*$/.test(origin))return false;
        hosts.add(origin);
      }
      localStorage.mobileHosts=JSON.stringify([...hosts]);
      return true;
    }
  };
  const clients=new Map(),answers=new Map(),ports=new Map();
  let pageId='',url='';
  function toPage(kind,fields={}){
    if(pageId)post('plugin',{packet:{pageId,kind,...fields}});
  }
  const tabs={
    onRemoved:removed,
    async query(){return pageId?[{id:1,url,active:true}]:[];},
    async sendMessage(tabId,msg){
      if(!pageId || tabId!==1) throw Error('NO_TAB');
      const id=crypto.randomUUID();
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{answers.delete(id);reject(Error('TAB_TIMEOUT'));},35000);
        answers.set(id,v=>{clearTimeout(timer);resolve(v);});
        toPage('tab',{id,msg});
      });
    },
    async create({url}){openPage(url);return {id:2,url};},
    async reload(){post('refresh');}
  };
  function dispatch(msg,sender){
    return new Promise(resolve=>{
      const waited=messages.emit(copy(msg),sender,res=>resolve(copy(res)));
      if(!waited.includes(true))resolve(undefined);
    });
  }
  function makePort(name,sender,send,end){
    let live=true;
    return {name,sender,onMessage:event(),onDisconnect:event(),
      postMessage(msg){if(live)send(copy(msg));},
      disconnect(){if(live){live=false;this.onDisconnect.emit();end();}}};
  }
  function api(path){
    const sender={id:extID,url:path};
    const onChanged=event();
    const route=(...args)=>onChanged.emit(...args);
    if(path)changes.addListener(route);
    const client={storage:path?{...storage,onChanged}:storage,permissions,tabs,action:{async setBadgeText(){}},
      commands:{onCommand:event()},runtime:{
        id:extID,onMessage:messages,onConnect:connections,
        getURL:file=>new URL(file,base).href,
        getManifest:()=>({version:'2.7.0.46',name:'Better Subs',background:{service_worker:'background-worker.js'}}),
        async getPlatformInfo(){return {os:'android'};},
        sendMessage:msg=>dispatch(msg,sender),
        connect({name}){
          const outer=makePort(name,sender,m=>queueMicrotask(()=>inner.onMessage.emit(m)),()=>inner.disconnect());
          const inner=makePort(name,sender,m=>queueMicrotask(()=>outer.onMessage.emit(m)),()=>outer.disconnect());
          connections.emit(outer);
          return inner;
        }
      },dispose:()=>changes.removeListener(route)};
    return client;
  }
  function detach(){
    pageId='';url='';
    for(const p of [...ports.values()])p.disconnect();
    for(const done of answers.values())done(null);
    answers.clear();
    removed.emit(1);
    window.fullState?.({});
  }
  function packet(m){
    if(m.kind==='reset'){detach();return;}
    if(!m.pageId || !/^https:\/\/www\.crunchyroll\.com\//.test(m.pageUrl))return;
    if(m.kind==='hello'){
      if(pageId)detach();
      pageId=m.pageId;
    }
    if(m.pageId!==pageId)return;
    url=m.pageUrl;
    const {id,msg}=m;
    const sender={id:extID,url,frameId:0,tab:{id:1,url},documentId:pageId};
    switch(m.kind){
      case 'state':window.fullState?.(m.value);break;
      case 'request':
        dispatch(msg,sender).then(result=>{
          if(pageId===m.pageId)toPage('response',{id,msg:result});
        });
        break;
      case 'answer':
        if(answers.has(id)){
          answers.get(id)(msg);answers.delete(id);
        }
        break;
      case 'connect':{
        if(m.name!=='MT_STREAM' || ports.size>=6 || ports.has(id))return;
        const port=makePort(m.name,sender,v=>toPage('send',{id,msg:v}),
          ()=>{ports.delete(id);toPage('end',{id});});
        ports.set(id,port);
        connections.emit(port);
        break;
      }
      case 'send':ports.get(id)?.onMessage.emit(msg);break;
      case 'end':ports.get(id)?.disconnect();break;
    }
  }
  const pending=new Map();
  function service(m){pending.get(m.id)?.(m);}
  function nativeFetch(input,init={}){
    const u=new URL(input);
    const allowed=[...granted()].some(pattern=>{
      const prefix=u.protocol+'//';
      if(!pattern.startsWith(prefix))return false;
      const host=pattern.slice(prefix.length,-2);
      return host===u.hostname || host.startsWith('*.') &&
        (host.slice(2)===u.hostname || u.hostname.endsWith(host.slice(1)));
    });
    if(!allowed||u.username||u.password)return Promise.reject(Error('HOST_PERMISSION_REQUIRED'));
    return new Promise((resolve,reject)=>{
      const id=crypto.randomUUID();
      const finish=()=>{pending.delete(id);init.signal?.removeEventListener('abort',abort);};
      const abort=()=>{
        post('abort',{id});
        fail(new DOMException('Cancelled','AbortError'));
      };
      let controller;
      const fail=e=>{finish();reject(e);controller?.error(e);};
      if(init.signal?.aborted){abort();return;}
      init.signal?.addEventListener('abort',abort,{once:true});
      pending.set(id,m=>{
        try{
          if(m.error)return fail(Error('NETWORK_UNKNOWN'));
          if(m.status){
            const body=new ReadableStream({start(c){controller=c;},cancel(){abort();}});
            resolve(new Response([204,205,304].includes(m.status)?null:body,{status:m.status,headers:m.headers}));
          }
          if(m.chunk)controller.enqueue(Uint8Array.from(atob(m.chunk),c=>c.charCodeAt(0)));
          if(m.done){finish();controller.close();}
        }catch(e){fail(e);}
      });
      post('http',{id,url:u.href,method:init.method||'GET',headers:Object.fromEntries(new Headers(init.headers)),body:init.body||''});
    });
  }
  function local(from,to,text=''){
    const id=crypto.randomUUID();
    return new Promise((resolve,reject)=>{
      pending.set(id,m=>{pending.delete(id);m.error?reject(Error('LOCAL_FAILED')):resolve(m.text);});
      post('ml',{id,from,to,text});
    });
  }
  function frame(win){
    const file=win.location.href;
    if(!file.startsWith(base.href))throw Error('UNTRUSTED');
    const client=api(file);
    win.addEventListener('pagehide',client.dispose,{once:true});
    return client;
  }
  let active='';
  function openPage(path){
    const link=new URL(path,base);
    if(!link.href.startsWith(base.href)){
      if(link.protocol==='https:')post('browser',{url:link.href});
      return;
    }
    const filename=link.pathname.split('/').pop();
    if(!['popup.html','translation.html','subtitles.html','work.html','help.html'].includes(filename))return;
    let element=clients.get(filename);
    if(!element){
      element=document.createElement('iframe');
      element.title=filename;
      document.querySelector('#pages').append(element);
      clients.set(filename,element);
    }
    if(element.src!==link.href)element.src=link.href;
    for(const frame of clients.values())frame.hidden=frame!==element;
    active=filename;
    window.showPage(filename);
  }
  return {background:api(),packet,service,frame,local,fetch:nativeFetch,openPage,
    action:cmd=>toPage('action',{msg:cmd}),get active(){return active;}};
})();
