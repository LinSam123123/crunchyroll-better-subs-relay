(()=>{
  const mobile=parent.Mobile;
  Object.assign(window.chrome ||= {},mobile.frame(window));
  Object.defineProperty(window,'Translator',{configurable:true,value:{
    async create({sourceLanguage:from,targetLanguage:to,signal}){
      await mobile.local(from,to);
      signal.throwIfAborted();
      return {destroy(){},async translate(text,options){
        options.signal?.throwIfAborted();
        const value=await mobile.local(from,to,text);
        options.signal?.throwIfAborted();
        return value;
      }};
    }
  }});
  document.addEventListener('click',e=>{
    const anchor=e.target.closest?.('a[href]');
    if(!anchor||anchor.hash && anchor.pathname===location.pathname)return;
    e.preventDefault();
    mobile.openPage(anchor.href);
  },true);
  window.close=()=>parent.closePanel();
})();
