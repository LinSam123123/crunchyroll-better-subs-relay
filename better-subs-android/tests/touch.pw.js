async page=>{
  const screen=await (await page.request.get('http://127.0.0.1:18971/extension/screen.js')).text();
  const mobile=await page.context().browser().newContext({isMobile:true,hasTouch:true,viewport:{width:360,height:800}});
  try{
    const p=await mobile.newPage();
    p.setDefaultTimeout(3000);
    await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:`<!doctype html>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <body style="margin:0"><main style="min-width:540px;transform:translateZ(0);height:1300px">
        <header style="height:60px"></header>
        <div id="host" role="button" style="position:relative;aspect-ratio:16/9">
          <div style="height:100%;position:relative;left:16px;transform:translateX(10%)">
            <video style="width:100%;height:100%"></video></div>
          <button id="skip" style="position:absolute;top:5px;left:120px">跳过片头</button>
          <div style="position:absolute;display:flex;bottom:0;width:560px">
            <button>Play</button><button>Next</button><button>1x</button><button>Settings</button>
          </div>
        </div><h1>Episode</h1></main></body>`}));
    await p.addInitScript({content:`window.events=[];window.BetterEvents={postMessage:s=>events.push(JSON.parse(s))};\n${screen}`});
    await p.goto('https://www.crunchyroll.com/watch/TEST');
    await p.evaluate(()=>{
      const v=document.querySelector('video');
      window.state={paused:false,time:15,seeks:0,skips:0,desktop:0};
      Object.defineProperties(v,{duration:{value:120},paused:{get:()=>state.paused},currentTime:{
        get:()=>state.time,set:t=>{state.time=t;state.seeks++;}
      }});
      v.pause=()=>{state.paused=true;v.dispatchEvent(new Event('pause'));};
      v.play=async()=>{state.paused=false;v.dispatchEvent(new Event('play'));};
      document.querySelector('#host').onclick=e=>{if(e.target.id!=='skip')state.desktop++};
      document.querySelector('#skip').onclick=()=>state.skips++;
      v.dispatchEvent(new Event('play'));
      v.dispatchEvent(new Event('durationchange'));
    });
    const check=(ok,message)=>{if(!ok) throw Error(message);};
    const slider=p.getByRole('slider');
    await p.touchscreen.tap(30,150);
    check(!await slider.isVisible(),'Tap did not hide controls');
    await p.touchscreen.tap(30,150);
    check(await slider.isVisible(),'Tap did not reveal controls');
    await p.locator('#skip').tap();
    const state=()=>p.evaluate(()=>window.state);
    check(!(await state()).paused && !(await state()).desktop && (await state()).skips===1,'Touch propagation');
    const client=await mobile.newCDPSession(p);
    const box=await slider.boundingBox();
    const touch=(type,f,dy=0)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:f==null?[]:
      [{x:box.x+f*box.width,y:box.y+box.height/2+dy}]});
    await touch('touchStart',.1);
    await touch('touchMove',.75,-50);
    await p.waitForFunction(()=>document.querySelector('#bs-touch').shadowRoot.querySelector('#preview').textContent==='1:30');
    check((await state()).seeks===0,'Premature seek');
    await touch('touchEnd');
    const dragged=await state();
    check(dragged.seeks===1 && Math.abs(dragged.time-90)<1 && !dragged.paused,'Seek failed '+JSON.stringify(dragged));
    await p.getByRole('button',{name:'暂停',exact:true}).tap();
    check((await state()).paused,'Play button '+JSON.stringify(await state()));
    await touch('touchStart',.5);
    await touch('touchEnd');
    const paused=await state();
    check(paused.paused && paused.time===60,'Paused seek '+JSON.stringify(paused));
    await touch('touchStart',.8);
    await touch('touchCancel');
    check((await state()).seeks===2,'Canceled drag committed');
    await p.locator('#host').screenshot({path:'better-subs-android/output/playwright/touch.png'});
    await p.evaluate(()=>{window.scrollTo(130,35);BetterScreen.enter();});
    await p.setViewportSize({width:800,height:360});
    const wide=await p.locator('video').boundingBox();
    check(wide.x===0 && wide.y===0 && wide.width===800 && wide.height===360,'Off-center '+JSON.stringify(wide));
    await p.evaluate(()=>BetterScreen.leave());
    await p.setViewportSize({width:360,height:800});
    const narrow=await p.locator('video').boundingBox();
    check(narrow.width===360 && narrow.x===0,'Portrait overflow');
    return {dragged,wide,narrow};
  }finally{await mobile.close();}
}
