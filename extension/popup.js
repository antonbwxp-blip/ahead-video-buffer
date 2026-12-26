'use strict';
const el=id=>document.getElementById(id);
const stamp=s=>{
  const n=Math.floor(Math.max(0,s)), pad=x=>String(x).padStart(2,'0');
  return (n>=3600?Math.floor(n/3600)+':'+pad(Math.floor(n/60)%60):Math.floor(n/60))+':'+pad(n%60);
};
const labels={
  idle:['Ready','Open a regular YouTube video. If one is already open, refresh it once.'],
  ad:['Waiting','Ahead will check again after the ad.'],
  unavailable:['Waiting','Waiting for a supported recorded video.'],
  manual:['Inactive','YouTube is handling this video. Press Alt+B on the page to retry.'],
  hidden:['Inactive','Keep the video tab visible to buffer ahead.'],
  native:['YouTube','Showing YouTube’s own buffer while Ahead is inactive.'],
  missing:['YouTube','Showing YouTube’s own buffer. Try refreshing this video if Ahead stays inactive.'],
  preparing:['Preparing','Waiting for both audio and video. Showing YouTube’s own buffer.'],
  waiting:['Ready','Leave the player controls idle for a few seconds.'],
  filling:['Buffering','Keep this tab visible to continue buffering.'],
  stalled:['Waiting for data','No new buffered video in the last 8 seconds.'],
  limit:['At capacity','Chrome’s media buffer is full. Ahead will retry as you watch.'],
  full:['Target reached','Ahead will refill as you watch.'],
  end:['Fully loaded','The rest of the video is buffered.']
};
function render(data){
  const mode=Object.hasOwn(labels,data?.mode)?data.mode:'idle';
  const [status,note]=labels[mode];
  el('status').textContent=status;
  el('status').className=['filling','full','end'].includes(mode)?'on':
    ['stalled','missing'].includes(mode)?'warn':'';
  el('note').textContent=note;
  const valid=[data?.t,data?.edge,data?.goal,data?.height].every(x=>Number.isFinite(x)&&x>=0&&x<1e8);
  document.querySelector('main').hidden=!valid;
  if(!valid)return;
  const lead=Math.max(0,data.edge-data.t);
  const pct=Math.min(100,Math.round(100*lead/Math.max(.01,data.goal)));
  el('count').textContent=stamp(lead);
  el('target').textContent=data.mirror?'Goal '+stamp(Math.ceil(data.goal)):'YouTube';
  el('fill').style.width=pct+'%';
  el('track').setAttribute('aria-valuenow',String(pct));
  el('track').setAttribute('aria-valuetext',stamp(lead)+' ahead');
  el('state').textContent=data.paused?'Paused at':'Playing at';
  el('play').setAttribute('d',data.paused?'M10 9v6m4-6v6':'M10 8v8l6-4z');
  el('position').textContent=stamp(data.t);
  el('edge').textContent=stamp(data.edge);
  el('quality').textContent=data.height?data.height+'p':'—';
}
async function inspect(){
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    render(await chrome.tabs.sendMessage(tab.id,'inspect-buffer',{frameId:0}));
  }catch{render(null)}
  setTimeout(inspect,650);
}
const origins=['https://www.youtube.com/*'];
const scripts=['ahead','state'].map((id,i)=>({
  id,js:[id+'.js'],matches:origins,world:i?'ISOLATED':'MAIN',
  runAt:'document_start',persistAcrossSessions:true
}));
function setup(note){
  el('status').textContent='Off';
  el('setup').hidden=false;
  el('enable').disabled=false;
  el('note').textContent=note;
}
async function start(grant=false){
  try{
    el('enable').disabled=true;
    const ok=grant?await chrome.permissions.request({origins}):await chrome.permissions.contains({origins});
    if(!ok)return setup('Access is optional. You can turn it off in Chrome’s extension settings.');
    const current=await chrome.scripting.getRegisteredContentScripts();
    const missing=scripts.filter(s=>!current.some(c=>c.id===s.id));
    if(missing.length)await chrome.scripting.registerContentScripts(missing);
    el('setup').hidden=true;
    inspect();
  }catch{setup('Chrome could not enable Ahead. Check site access and try again.')}
}
el('enable').addEventListener('click',()=>start(true));
start();
