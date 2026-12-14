import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import vm from 'node:vm';

const base=fileURLToPath(new URL('.',import.meta.url));
const source=join(base,'../extension');
const assets=join(base,'app/src/main/assets');
const out=join(assets,'extension');
const read=path=>readFileSync(join(source,path),'utf8');
const write=(path,body)=>writeFileSync(join(out,path),body);
const manifest=JSON.parse(read('manifest.json'));
if(manifest.version!=='2.7.0.46') throw Error('Review Android adapters before changing extension versions');
mkdirSync(out,{recursive:true});
const mobileAsset=path=>readFileSync(join(assets,path),'utf8');
const icons=Object.fromEntries(['play','pause','rotate-ccw','rotate-cw','maximize','minimize','ellipsis','x']
  .map(name=>[name,mobileAsset(`icons/${name}.svg`).trim()]));
const screen=`(()=>{
  if(window!==top || window.BetterScreen) return;
  const icons=${JSON.stringify(icons)};
  ${mobileAsset('touch.js')}
  ${mobileAsset('screen.js')}
})();`;
new vm.Script(screen);
write('screen.js',screen);
for(const path of ['icons','lib','lib/octopus']){
  mkdirSync(join(out,path),{recursive:true});
  for(const item of readdirSync(join(source,path),{withFileTypes:true})){
    const file=join(path,item.name);
    if(item.isFile()) write(file,readFileSync(join(source,file)));
  }
}
for(const path of ['LICENSE.txt','NOTICE.md','THIRD_PARTY_NOTICES.md'])write(path,read(path));
for(const page of ['help','popup','translation','subtitles','work']){
  const html=read(page+'.html').replace(/<head>/i,
    '<head><script src="../frame.js"></script>').replace('</head>','<link rel="stylesheet" href="../mobile.css"></head>');
  write(page+'.html',html);
  for(const [,file] of html.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))"/g)) write(file,read(file));
}
write('lib/i18n.js',read('lib/i18n.js').replace("NS.location?.protocol === 'chrome-extension:'","true"));
const localLabels=read('lib/i18n-local.js')
  .replaceAll('浏览器本地翻译','手机本地翻译')
  .replaceAll('翻译期间请保持此设置页打开。','翻译时可以收起面板。')
  .replaceAll('保持此页打开，返回播放器开始翻译。','可以返回播放器开始翻译。')
  .replaceAll('，并保持该设置页打开','');
write('lib/i18n-local.js',localLabels);
write('background-worker.js',`(function(chrome, fetch){\n${read('background-worker.js')}\n})(Mobile.background,Mobile.fetch);`);
const [main,isolated]=manifest.content_scripts;
const modules=main.js.map(path=>{
  let js=read(path);
  if(path==='interceptor.js'){
    js=js.replace('  watchForPlayer();',`  const mobileResize = new ResizeObserver(() => {
    if (overlayActive) { renderer.invalidate(); onTimeUpdate(); }
  });
  attachActions({
      menu: () => sourceMenu.open(true), external:openExternalSubs, work:openWorkProfile,
      timing:openTimingPanel, upload:promptLoadFile, export:openExportPanel,
      toggle:()=>document.getElementById(BTN_ID)?.click(),
      translate:()=>_translating ? cancelTranslate() : translateToTarget({fast:isQuickDefault()}),
      options:openTranslatePanel, clear:clearMtTracks
    }, () => ({ready:!!currentEp(),running:!!_translating,configured:isMtConfigured() && isMtEnabled()}));
  watchForPlayer();`).replace('function setupPlayer(video) {',`function setupPlayer(video) {
    if (videoEl !== video) { mobileResize.disconnect(); mobileResize.observe(video); }`);
    if(!js.includes('attachActions({')) throw Error('Missing player commands');
    if(!js.includes('mobileResize.observe(video)')) throw Error('Missing mobile resize hook');
  }
  if(path==='lib/cue-renderer.js'){
    js=js.replace('const fudge = trueSize ? signScale() : 0.65;',`if (!trueSize) {
        const authored = cue.fontSize && cue.playResY ? cue.fontSize / cue.playResY * vh * 0.65 : 0;
        const readable = Math.max(13, Math.min(26, vh * 0.05));
        return Math.round(Math.max(authored, readable) * scale) + 'px';
      }
      const fudge = signScale();`)
      .replace('      reposition();\n      // Map cues', '      overlayEl.style.display = "block";\n      reposition();\n      // Map cues');
  }
  if(path==='lib/i18n-local.js')js=localLabels;
  if(path==='lib/source-menu.js') js=js.replace('return { injectButton,','return { open, injectButton,')
    .replace('function open() {','function open(mobile=false) {')
    .replace(/if \(!menuBtn\) return;\s+const menu = document.createElement\('div'\);/,
      `if (!menuBtn && !mobile) return;
       const menu = document.createElement('div'); if(mobile) menu.dataset.mobile='1';`)
    .replace('function positionMenu(menu) {',`function positionMenu(menu) {
      if(menu.dataset.mobile){
        Object.assign(menu.style,{position:'fixed',left:'50%',top:'50%',transform:'translate(-50%,-50%)',
          maxHeight:'80vh',maxWidth:'90vw',width:'320px',overflowY:'auto'});
        return;
      }`)
    .replace('document.fullscreenElement ?? video?.parentElement ?? document.body',
      'document.fullscreenElement ?? (mobile ? document.body : video?.parentElement) ?? document.body');
  return js;
});
const content=isolated.js.filter(path=>!['lib/iso-bundle.js','lib/i18n.js','lib/i18n-player.js'].includes(path)).map(read);
const adapter=readFileSync(join(assets,'content-adapter.js'),'utf8');
const script=`(()=>{
  if(window!==top || location.origin!=='https://www.crunchyroll.com')return;
  function start(){
    ${adapter}
    ${modules.join('\n;\n')}
    ${content.join('\n;\n')}
  }
  if(document.documentElement) start();
  else new MutationObserver((_,observer)=>{
    if(document.documentElement){observer.disconnect(); start();}
  }).observe(document,{childList:true});
})();`;
new vm.Script(script);
write('player-full.js',script);
