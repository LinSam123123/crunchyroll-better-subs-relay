'use strict';
class Timeline {
  constructor(text,name) {
    this.cues=CRSubFix.parser.parseSubtitles(text,name);
    if (!this.cues.length || this.cues.length>30000) throw Error('字幕为空、格式不支持或超过 30,000 条');
    let latest=0;
    this.ends=this.cues.map(c=>latest=Math.max(latest,c.end));
    this.translated={};
  }
  missing(limit, time) {
    let start=this.cues.findIndex(c=>c.end>time);
    if (start<0) start=0;
    const rows=[];
    let chars=0;
    for (let n=0;n<this.cues.length && rows.length<limit;n++) {
      const id=(start+n)%this.cues.length;
      if (this.translated[id]) continue;
      const text=this.cues[id].text;
      if (chars+text.length>6000 && rows.length) break;
      if (text.length>6000) throw Error(`第 ${id+1} 条过长，请先精简字幕`);
      rows.push({id,text});
      chars+=text.length;
    }
    return rows;
  }
  accept(sent,rows) {
    const expected=new Set(sent.map(r=>r.id)), next={};
    for (const {id,text} of rows) {
      if (!expected.delete(id) || typeof text!=='string' || !text.trim() || text.length>12000)
        throw Error('译文编号或文本无效');
      next[id]=text.trim();
    }
    if (expected.size) throw Error('译文有缺行，请重新翻译本批');
    Object.assign(this.translated,next);
  }
  line(id,mode) {
    const text=this.cues[id].text, result=this.translated[id];
    if(mode==='off') return '';
    if(!result || text===result || mode==='original') return text;
    return mode==='both'?result+'\n'+text:result;
  }
  at(t,mode) {
    let lo=0,hi=this.ends.length;
    while (lo<hi) {
      const mid=(lo+hi)>>1;
      if(this.ends[mid]<=t) lo=mid+1; else hi=mid;
    }
    const visible=new Set();
    for(let i=lo;i<this.cues.length && this.cues[i].start<=t;i++)
      if(this.cues[i].end>t) visible.add(this.line(i,mode));
    return [...visible].join('\n');
  }
  srt(mode,offset) {
    const stamp=t=>{
      const ms=Math.max(0,Math.round(t*1000)+offset);
      const pad=n=>String(Math.floor(n)).padStart(2,'0');
      return `${pad(ms/3600000)}:${pad(ms/60000%60)}:${pad(ms/1000%60)},${String(ms%1000).padStart(3,'0')}`;
    };
    let n=0;
    return this.cues.map(({start,end},id)=>end*1000+offset<=0?'':(
      `${++n}\n${stamp(start)} --> ${stamp(end)}\n${this.line(id,mode==='off'?'both':mode)}\n\n`
    )).join('');
  }
}
