async page=>{
  const base='http://127.0.0.1:18971/';
  const errors=[],seen=[];
  const panel=await page.context().newPage(), video=await page.context().newPage();
  for(const p of [panel,video]){
    p.on('pageerror',e=>errors.push(e.message.slice(0,130)));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,130));});
  }
  await panel.setViewportSize({width:360,height:760});
  await panel.exposeFunction('toVideo',m=>video.evaluate(x=>x.screen?BetterScreen.enter():window.BetterMobile?.(x),m));
  await panel.addInitScript(()=>{
    window.Phone={seal:(k,s)=>'fixture:'+s,unseal:(k,s)=>s.slice(8),post:str=>{
      const m=JSON.parse(str);
      if(m.cmd==='fullscreen')window.toVideo({screen:true});
      if(m.cmd==='plugin')window.toVideo(m.packet);
      if(m.cmd==='ml')queueMicrotask(()=>receive({type:'service',id:m.id,text:'模拟译文'+m.text}));
      if(m.cmd==='http'){
        const answer=fields=>receive({type:'service',id:m.id,...fields});
        const chunk=text=>answer({chunk:btoa(String.fromCharCode(...new TextEncoder().encode(text)))});
        answer({status:200,headers:{'content-type':m.url.startsWith('https://jimaku.cc/')?'application/json':'text/event-stream'}});
        if(m.url.startsWith('https://jimaku.cc/')){
          chunk(JSON.stringify([{id:7,name:'Fixture Academy',flags:{}}]));
        }else{
          const data=JSON.parse(m.body);
          const input=JSON.parse(data.messages[1].content);
          for(const item of input.items){
            const content=JSON.stringify({id:item.id,text:'流式译文'+item.text})+'\n';
            chunk('data: '+JSON.stringify({choices:[{index:0,delta:{content}}]})+'\n\n');
          }
          chunk('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
        }
        answer({done:true});
      }
    }};
  });
  await panel.goto(base+'index.html');
  await panel.evaluate(()=>receive({type:'edition',full:true,pref:true}));
  const screen=await (await page.request.get(base+'extension/screen.js')).text();
  const player=await (await page.request.get(base+'extension/player-full.js')).text();
  await video.setViewportSize({width:360,height:740});
  await video.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.startsWith('/playback/'))return route.fulfill({json:{audioLocale:'ja-JP',versions:[],subtitles:{'en-US':'https://www.crunchyroll.com/fixture.vtt'}}});
    if(path.endsWith('.vtt'))return route.fulfill({contentType:'text/vtt',body:'WEBVTT\n\n00:00:00.000 --> 00:00:04.000\nFirst subtitle.\n\n00:00:05.000 --> 00:00:09.000\nSecond line.'});
    return route.fulfill({contentType:'text/html',body:`<!doctype html><html><head><title>Test</title></head>
      <body style="margin:0"><main style="transform:translateZ(0);min-height:900px">
      <header style="height:56px"></header>
      <div style="position:relative;width:100%;aspect-ratio:16/9">
        <div style="height:100%"><video style="width:100%;height:100%;object-fit:cover"></video></div>
        <div style="display:flex;position:absolute;bottom:0;left:0;width:100%;height:44px"><button style="min-width:260px">Play</button><button>Volume</button><button>1x</button><button aria-label="Subtitles">Subtitles</button><button>Fullscreen</button></div>
      </div></main></body></html>`});
  });
  await video.exposeFunction('toPanel',m=>{
    seen.push(m.msg?.type||m.kind);
    return panel.evaluate(m=>receive(m),{...m,pageUrl:video.url()});
  });
  await video.addInitScript({content:`window.BetterEvents={postMessage:m=>window.toPanel(JSON.parse(m))};\n${screen}\n${player}`});
  await video.goto('https://www.crunchyroll.com/watch/TEST/demo');
  await video.evaluate(()=>fetch('/playback/v4/TEST/web/chrome/play').then(r=>r.json()));
  await panel.locator('#toggle').click();
  const result={errors,seen};
  try{
    await panel.locator('[data-action=external]:enabled').waitFor({timeout:4000});
    await panel.screenshot({path:'better-subs-android/output/playwright/full.png'});
    const widths={};
    for(const [button,file,selector] of [
      ['[data-tab=options]','translation','#provider'],['[data-page="popup.html"]','popup','#toggleEnabled'],
      ['[data-action=external]','subtitles','#source'],['[data-action=work]','work','main']]){
      await panel.locator(button).click();
      const f=panel.frameLocator(`iframe[title="${file}.html"]`);
      await f.locator(selector).first().waitFor({state:'attached',timeout:4500});
      await panel.waitForTimeout(350);
      widths[file]=await f.locator('body').evaluate(e=>[e.scrollWidth,e.clientWidth,e.innerText.slice(0,100)]);
      result.widths=widths;
      await panel.screenshot({path:`better-subs-android/output/playwright/${file}.png`});
      if(file==='subtitles'){
        await f.locator('#jimakuSettings summary').click();
        await f.locator('#jimakuKey').fill('fixture-only-12345678901234567890123456');
        await f.locator('#jimakuSaveKey').click();
        await panel.waitForTimeout(400);
        await f.locator('#source').selectOption('jimaku',{timeout:3000});
        await f.locator('#query').fill('Fixture');
        await f.locator('#search').click({timeout:3000});
        await panel.waitForTimeout(500);
        result.jimaku=(await f.locator('body').innerText()).includes('Fixture Academy');
      }
      await panel.locator('[data-tab=sub]').click();
    }
    await panel.locator('[data-tab=options]').click();
    const f=panel.frameLocator('iframe[title="translation.html"]');
    await f.locator('#provider').selectOption('local');
    await f.locator('#enabled').check();
    await f.locator('#target').selectOption('zh-CN',{timeout:2000});
    await f.locator('#save').click();
    await f.locator('#localPrepare').click({timeout:3500});
    await panel.waitForTimeout(400);
    result.local=await f.locator('#localStatus').textContent();
    await panel.locator('[data-tab=sub]').click();
    await panel.locator('[data-action=translate]').click();
    await panel.waitForTimeout(1600);
    result.video=await video.evaluate(()=>({
      tracks:CRSubFix.episode.current()?.listCustomSources().map(r=>r.label),
      status:document.body.innerText.slice(-200)
    }));
    const box=()=>video.locator('video').boundingBox();
    const before=await box();
    const edge=await video.getByRole('button',{name:'全屏',exact:true}).boundingBox();
    if(!edge || edge.x+edge.width>361) throw Error('Clipped player controls');
    await panel.setViewportSize({width:320,height:60});
    await panel.locator('#maximize').click();
    await video.locator('[data-bs-screen]').waitFor({timeout:2000});
    await video.setViewportSize({width:800,height:360});
    await video.waitForFunction(()=>document.querySelector('video').clientHeight===360,null,{timeout:2000});
    const wide=await box();
    const fit=await video.locator('video').evaluate(v=>getComputedStyle(v).objectFit);
    const band=await video.locator('[data-cr-band]').first().boundingBox({timeout:2000});
    await video.evaluate(()=>BetterScreen.leave());
    await video.setViewportSize({width:360,height:740});
    const after=await box();
    result.screen={before,wide,fit,band,after};
    if(wide.width!==800 || wide.height!==360 || wide.x || wide.y || fit!=='contain' ||
       !band || band.y<180 || band.y+band.height>360 || before.width!==360 ||
       JSON.stringify(before)!==JSON.stringify(after)) throw Error('Screen geometry');
    await panel.setViewportSize({width:360,height:760});
    await video.evaluate(()=>document.querySelector('#cr-bsub-menu-btn')?.remove());
    await panel.evaluate(()=>Mobile.action('menu'));
    await panel.waitForTimeout(150);
    result.menu=await video.evaluate(()=>document.body.innerText.slice(-150));
    await panel.locator('#quick').click();
    await f.locator('#provider').selectOption('relay');
    await f.locator('#baseUrl').fill('https://relay.example/v1');
    await f.locator('#model').fill('fixture');
    await f.locator('#apiKey').fill('fake-value-for-testing');
    await f.locator('#translationMode').selectOption('episode-stream');
    await f.locator('#save').click();
    await panel.waitForTimeout(550);
    result.saved=await f.locator('#status').textContent();
    await panel.locator('[data-tab=sub]').click();
    await panel.locator('[data-action=translate]').click();
    await panel.waitForTimeout(1400);
    result.streaming=await video.evaluate(()=>document.body.innerText.slice(0,200));
  }catch(e){result.error=e.message.slice(0,210);}
  result.status=await panel.locator('#status').textContent();
  await video.close();await panel.close();
  if(result.error || result.errors.length || !result.jimaku || !result.streaming?.includes('流式译文') ||
    !result.video?.status.includes('模拟译文') || !result.menu?.includes('学习模式'))throw Error(JSON.stringify(result));
  return result;
}
