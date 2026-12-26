const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {test}=require('node:test');
const read=file=>fs.readFileSync(path.join(__dirname,'../extension',file),'utf8').replace(/^\uFEFF/,'');
const manifest=JSON.parse(read('manifest.json'));
test('release is standalone with optional site access',()=>{
  assert.deepEqual(manifest.permissions,['scripting']);
  assert.deepEqual(manifest.optional_host_permissions,['https://www.youtube.com/*']);
  for(const f of Object.values(manifest.icons))assert.ok(read(f).length);
  for(const f of ['ahead.js','state.js','popup.js']){
    new vm.Script(read(f));
    assert.doesNotMatch(read(f),/localhost|127\.0\.0\.1|fetch\(|eval\(|chrome-extension:|[a-z]:\\Users\\/i);
  }
});
const person=()=>({style:{},setAttribute(k,v){this[k]=v},addEventListener(k,fn){this[k]=fn}});
async function popup(permission,snapshot){
  const nodes={},el=id=>nodes[id]??=person();
  let registrations=[],calls=0;
  const chrome={permissions:{contains:async()=>permission,request:async()=>true},
    scripting:{getRegisteredContentScripts:async()=>[],registerContentScripts:async a=>registrations.push(...a)},
    tabs:{query:async()=>[{id:41}],sendMessage:async()=>{calls++;return snapshot}}};
  vm.runInNewContext(read('popup.js'),{chrome,document:{querySelector:el,getElementById:el},setTimeout(){}});
  await new Promise(setImmediate);
  return {el,registrations,calls:()=>calls};
}
test('no access or registration before opt-in, then register both scripts',async()=>{
  const p=await popup(false,null);
  assert.equal(p.el('setup').hidden,false);assert.equal(p.calls(),0);assert.equal(p.registrations.length,0);
  await p.el('enable').click();await new Promise(setImmediate);
  assert.equal(p.registrations.length,2);
  assert.deepEqual(p.registrations.map(x=>x.world),['MAIN','ISOLATED']);
  for(const s of p.registrations)assert.deepEqual([...s.matches],manifest.optional_host_permissions);
  assert.equal(p.el('main').hidden,true);
});
test('popup shows continuous seconds ahead, truthful status and quality',async()=>{
  const {el}=await popup(true,{mode:'filling',height:2160,t:107,edge:199,paused:true,goal:300,mirror:true});
  assert.equal(el('count').textContent,'1:32');
  assert.equal(el('position').textContent,'1:47');
  assert.equal(el('edge').textContent,'3:19');
  assert.equal(el('quality').textContent,'2160p');
  assert.equal(el('fill').style.width,'31%');
  assert.equal(el('state').textContent,'Paused at');
});
function simulate(){
  let now=0,tick,frame,edge=50,quota=false,n=0;
  class Events{
    constructor(){this.events={};this.style={}}
    addEventListener(k,f){this.events[k]=f}
    removeEventListener(k){delete this.events[k]}
    dispatchEvent(e){this.events[e.type]?.(e)}
    append(el){el.isConnected=true}
    attachShadow(){return new Events()}
    remove(){this.isConnected=false}
    setAttribute(){}
  }
  class BufferMock extends Events{
    mode='segments';timestampOffset=0;buffered={length:0};
    appendBuffer(){if(quota&&this.isCopy){const e=new Error();e.name='QuotaExceededError';throw e}}
  }
  class Source extends Events{
    readyState='open';sourceBuffers=[];isCopy=!!n++;
    addSourceBuffer(){const b=new BufferMock();b.isCopy=this.isCopy;this.sourceBuffers.push(b);return b}
  }
  const video=()=>Object.assign(new Events(),{paused:true,played:{length:1},volume:1,videoHeight:2160,readyState:4,clientWidth:800,
    duration:1000,currentTime:10,playbackRate:1,play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true},
    buffered:{length:2,start:i=>i?900:0,end:i=>i?1000:edge}});
  const v=video(),m=video(),win=new Events(),doc=new Events(),p=new Events();
  let serial=0;
  class Address extends URL{static createObjectURL(){return 'blob:'+serial++}}
  class E{constructor(type,opts){this.type=type;Object.assign(this,opts)}}
  Object.assign(win,{MediaSource:Source,SourceBuffer:BufferMock});
  Object.assign(doc,{querySelector:()=>p,createElement:k=>k==='video'?m:new Events()});
  Object.assign(p,{matches:()=>false,querySelector:k=>k.startsWith('video.')?v:null,classList:{contains:()=>false}});
  let handle;
  const ctx={window:win,self:win,top:win,document:doc,location:new URL('https://www.youtube.com/watch?v=fixture'),
    chrome:{runtime:{id:'test',onMessage:{addListener:fn=>handle=fn}}},URL:Address,MediaSource:Source,Event:E,CustomEvent:E,
    MutationObserver:class{observe(){}disconnect(){}},performance:{now:()=>now},setInterval:f=>{tick=f;return 1},
    requestAnimationFrame:f=>frame=f,setTimeout(){}};
  vm.runInNewContext(read('ahead.js'),ctx);vm.runInNewContext(read('state.js'),ctx);
  const source=new Source();v.currentSrc=Address.createObjectURL(source);
  const b=source.addSourceBuffer('video/webm');source.addSourceBuffer('audio/webm');
  function info(){let result;handle('inspect-buffer',{id:'test'},value=>result=value);return result}
  const step=(dt=2000)=>{now+=dt;tick();const f=frame;frame=null;f?.()};
  step();step();step();
  function toggle(repeat=false){
    const key={isTrusted:true,code:'KeyK',type:'keydown',repeat,preventDefault(){},stopImmediatePropagation(){}};
    win.dispatchEvent(key);
  }
  return {step,info,v,m,doc,toggle,append(limited){quota=limited;b.appendBuffer(new Uint8Array([1,2,3]))},load(to){edge=to}};
}
test('a keyboard resume at capacity keeps both clocks and holding K only toggles once',()=>{
  const p=simulate();p.append(true);const fetchAt=p.v.currentTime;
  p.toggle();p.toggle(true);p.step();
  assert.equal(p.info().mode,'limit');assert.equal(p.info().paused,false);
  assert.equal(p.info().t,10);assert.equal(p.v.currentTime,fetchAt);
  p.toggle();p.step(15000);assert.equal(p.info().paused,true);assert.equal(p.info().t,10);
});
test('a frozen playback clock falls back to YouTube at the displayed position',()=>{
  const p=simulate();p.toggle();p.step(6000);
  assert.equal(p.info().mode,'manual');assert.equal(p.v.currentTime,10);assert.equal(p.v.paused,false);
});
test('paused refill keeps the viewing frame, stops at target and ignores ranges beyond a gap',()=>{
  const p=simulate();
  assert.equal(p.info().paused,true);assert.equal(p.info().mode,'filling');
  assert.equal(p.info().edge,50);assert.equal(p.info().t,10);
  assert.ok(p.v.currentTime>40);assert.equal(p.m.paused,true);
  p.load(312);p.step();assert.equal(p.info().mode,'full');assert.equal(p.info().t,10);
  p.doc.hidden=true;p.doc.dispatchEvent({type:'visibilitychange'});
  assert.equal(p.v.currentTime,10);assert.ok(p.v.paused);
});
test('capacity pressure suspends filling without losing the reserve',()=>{
  const p=simulate();p.append(true);assert.equal(p.info().mode,'limit');p.step();
  assert.equal(p.info().edge,50);assert.equal(p.info().t,10);
  p.append(false);p.m.currentTime=15;p.step();assert.equal(p.info().mode,'filling');
});
