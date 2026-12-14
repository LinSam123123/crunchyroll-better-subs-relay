import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const asset=name=>readFileSync(new URL('../app/src/main/assets/'+name+'.js',import.meta.url),'utf8');
const Timeline=vm.runInNewContext(asset('vendor/subtitle-parser')+'\n'+asset('timeline')+'\nTimeline');

test('overlap, out-of-order results, resume and shifted SRT',()=>{
  const t=new Timeline('1\n00:00:01,000 --> 00:00:04,000\nFirst\n\n2\n00:00:02,500 --> 00:00:03,000\nSecond','a.srt');
  assert.equal(t.at(2.6,'both'),'First\nSecond');
  assert.equal(t.at(3,'both'),'First');
  assert.throws(()=>t.accept(t.missing(2,0),[{id:0,text:'一'},{id:0,text:'二'}]));
  t.accept(t.missing(1,0),[{id:0,text:'一'}]);
  assert.equal(t.missing(2,0).length,1);
  t.accept(t.missing(1,0),[{id:1,text:'二'}]);
  assert.equal(t.at(2.6,'both'),'一\nFirst\n二\nSecond');
  assert.match(t.srt('target',100),/00:00:02,600 --> 00:00:03,100\n二/);
  assert.equal(t.missing(2,2).length,0);
});
test('VTT and ASS/SSA use original parser',()=>{
  const t=new Timeline('WEBVTT\n\n00:01.000 --> 00:02.000\nA &amp; B','a.vtt');
  assert.equal(t.at(1,'both'),'A & B');
  for(const ext of ['ass','ssa']){
    const s=new Timeline('[Events]\nFormat: Layer, Start, End, Style, Text\nDialogue: 0,0:00:01.00,0:00:02.00,Default,{\\i1}A\\NB','a.'+ext);
    assert.equal(s.at(1.5,'both'),'A\nB');
  }
});
test('v4 before SPA navigation, caption priority and episode isolation',async()=>{
  const messages=[],timers=[];
  const ctx={URL,AbortController,TextDecoder,setTimeout,clearTimeout,clearInterval,setInterval(fn){timers.push(fn);},
    document:{querySelectorAll:()=>[],getElementById:()=>null},location:{pathname:'/watch/old',href:'https://www.crunchyroll.com/watch/old'},
    XMLHttpRequest:class {},BetterEvents:{postMessage:s=>messages.push(JSON.parse(s))},
    fetch:async url=>url instanceof Request?Response.json({versions:[{guid:'new',audio_locale:'ja-JP'}],
      captions:{en:{url:'https://example.org/cc.vtt'}},subtitles:{en:'https://example.org/sub.vtt'}}):new Response('fixture')};
  ctx.self=ctx.top=ctx.window=ctx;
  vm.runInNewContext(['vendor/playback-api','vendor/sub-suppression','player'].map(asset).join('\n'),ctx);
  await ctx.fetch(new Request('https://www.crunchyroll.com/playback/v4/dub/web/chrome/play?locale=en'));
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(messages.some(m=>m.type==='tracks'),false);
  ctx.location.pathname='/watch/new';
  timers[0]();
  assert.deepEqual(messages.at(-1).languages,['en']);
  await ctx.BetterPlayer.load('new','en',23);
  assert.equal(messages.at(-1).name,'cc.vtt');
  ctx.location.pathname='/watch/next';
  timers[0]();
  assert.deepEqual(messages.at(-1),{type:'episode',episode:'next'});
});
