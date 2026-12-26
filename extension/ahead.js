// Ahead for ordinary YouTube watch pages.
(() => {
  'use strict';
  if (self !== top || location.origin !== 'https://www.youtube.com') return;
  const goal = 300;
  const stamp = n => Math.floor(n/60) + ':' + String(Math.floor(n%60)).padStart(2,'0');
  const key = () => location.pathname==='/watch' ? new URL(location.href).searchParams.get('v') : '';
  const player = () => document.querySelector('#movie_player');
  const main = () => player()?.querySelector('video.html5-main-video');
  const ad = () => player()?.matches('.ad-showing,.ad-interrupting');
  function endAt(v, t) {
    const ranges=v.buffered;
    for (let i=0; i<ranges.length; i++) {
      if (ranges.start(i)<=t && t<=ranges.end(i)) return ranges.end(i);
    }
    return t;
  }
  // Two independent MSE clocks in this tab. YouTube's own, paused element
  // stays near the downloaded edge. The visible element never seeks to fill.
  function makeRelay(){
    const feeds=new Map();
    if(!window.MediaSource || !window.SourceBuffer) return {find:()=>null,stop(){}};
    const create=URL.createObjectURL;
    const range=(b,t)=>{try{return endAt(b,t)}catch{return t}};
    function makeFeed(src,url){
      let out,copy,copyUrl,active=false,failed=false,closed=false,pending=0;
      const tracks=[];
      function close(){
        if(closed)return;
        closed=true;
        feeds.delete(url);
        for(const t of tracks)t.q.length=0;
        if(out){out.pause();out.removeAttribute('src');out.load()}
        if(copyUrl)URL.revokeObjectURL(copyUrl);
      }
      function fault(){
        failed=true;
        if(!active)close();
      }
      const feed={get out(){return out},get failed(){return failed||closed||!!out?.error},
        get limited(){return tracks.some(t=>t.retryAt!=null)},
        retry(){
          for(const t of tracks)if(t.retryAt!=null&&out.currentTime>=t.retryAt){
            t.retryAt=null;drain(t);
          }
        },
        duration(n){if(copy?.readyState==='open'&&!tracks.some(t=>t.buf?.updating))try{copy.duration=n}catch{}},
        get active(){return active},set active(v){active=v;if(!v&&failed)close()},
        ready(v){return !this.failed && !!out && !!v && !v.mediaKeys && tracks.some(t=>t.kind==='video') &&
          tracks.length===src.sourceBuffers.length && tracks.some(t=>t.kind==='audio') &&
          out.readyState>=1 && range(out,v.currentTime)>v.currentTime+.35},
        close
      };
      function trim(t,force=false){
        const b=t.buf;
        const pos=active?out?.currentTime:main()?.currentTime;
        if(!b || b.updating||!b.buffered.length||!Number.isFinite(pos))return false;
        // Removal extends to the next video keyframe. Leave enough history
        // for long GOPs so the displayed frame is never intentionally trimmed.
        const to=pos-(force?12:18);
        if(to>0 && b.buffered.start(0)<to-(force?0:12)){
          b.remove(0,to);return true;
        }
        return false;
      }
      function drain(t){
        if(failed||closed||!copy||copy.readyState!=='open'||t.buf?.updating||t.retryAt!=null)return;
        try{
          if(!t.buf){
            t.buf=copy.addSourceBuffer(t.mime);
            t.buf.addEventListener('error',fault);
            t.buf.addEventListener('updateend',()=>drain(t));
          }
          const b=t.buf;
          while(t.q.length&&!b.updating){
            const op=t.q[0];
            if(op.type==='change')b.changeType(op.mime);
            else if(op.type==='abort'){if(b.updating===false)b.abort()}
            else{
              if(op.mode!==b.mode)b.mode=op.mode;
              if(op.mode==='segments' && Math.abs(op.off-b.timestampOffset)>.0001)b.timestampOffset=op.off;
              b.appendBuffer(op.bytes);
              pending-=op.bytes.byteLength;
            }
            t.q.shift();
          }
          if(!b.updating&&!t.q.length)trim(t);
        }catch(err){
          const op=t.q[0];
          if(err.name==='QuotaExceededError' && op?.bytes){
            // YouTube can reuse the caller's memory as soon as appendBuffer returns.
            if(!op.retried){
              op.bytes=op.bytes.slice();op.retried=true;
              try{if(trim(t,true))return}catch{}
            }
            // Keep the reserve already built on browsers with smaller quotas.
            if(active&&range(out,out.currentTime)>out.currentTime+6){
              t.retryAt=out.currentTime+4;op.retried=false;return;
            }
          }
          fault();
        }
      }
      function init(){
        copy=new MediaSource();
        out=document.createElement('video');
        out.playsInline=true;out.preload='auto';out.controls=false;out.muted=true;
        out.setAttribute('aria-label','Ahead playback');
        out.addEventListener('encrypted',fault);
        out.addEventListener('error',fault);
        copy.addEventListener('sourceopen',()=>tracks.forEach(drain));
        copyUrl=create.call(URL,copy);out.src=copyUrl;
      }
      function follow(b,mime){
        if(failed||closed||!mime.match(/^(video|audio)\//))return;
        if(!out)init();
        const t={mime,kind:mime.split('/')[0],buf:null,q:[]};tracks.push(t);
        function put(op){
          if(failed||closed)return;
          if(op.bytes)pending+=op.bytes.byteLength;
          if(pending>64*1024*1024||t.q.length>500){fault();return}
          t.q.push(op);drain(t);
        }
        for(const name of ['appendBuffer','changeType','abort']){
          const real=b[name];if(!real)continue;
          b[name]=function(...args){
            const result=real.apply(this,args);
            if(!closed&&!failed)try{
              if(name==='appendBuffer'){
                const a=args[0];
                const bytes=ArrayBuffer.isView(a)?new Uint8Array(a.buffer,a.byteOffset,a.byteLength):new Uint8Array(a);
                put({type:'append',bytes:t.buf&&!t.buf.updating&&!t.q.length&&copy.readyState==='open'?bytes:bytes.slice(),off:b.timestampOffset,mode:b.mode});
              }else if(name==='changeType')put({type:'change',mime:args[0]});
              else put({type:'abort'});
            }catch{fault()}
            return result;
          };
        }
        drain(t);
      }
      const add=src.addSourceBuffer;
      src.addSourceBuffer=function(mime){
        const b=add.apply(this,arguments);
        try{follow(b,String(mime))}catch{fault()}
        return b;
      };
      // A newly selected source must not inherit the previous video's ranges.
      src.addEventListener('sourceclose',close,{once:true});
      src.addEventListener('sourceended',()=>{
        if(!copy||closed||failed)return;
        const finish=()=>{if(copy.readyState!=='open'||closed||failed||src.readyState!=='ended')return;
          if(tracks.some(t=>t.q.length||t.buf?.updating)){setTimeout(finish,150);return}
          try{copy.endOfStream()}catch{}
        };finish();
      });
      feeds.set(url,feed);
    }
    URL.createObjectURL=function(obj){
      const url=create.apply(this,arguments);
      if(obj instanceof MediaSource && (key()||openingWatch))try{makeFeed(obj,url)}catch{}
      return url;
    };
    return {find:v=>feeds.get(v?.currentSrc)||feeds.get(v?.src),stop(){for(const f of feeds.values())f.close()}};
  }

  const current=()=>performance.now();
  const relay=makeRelay();
  let openingWatch=false,roll=null,idleSince=current(),videoId=key(),skip='',lastPlay='',timer;

  const sourceOK=(r)=>r.v===main()&&r.id===key()&&r.v.currentSrc===r.src&&!ad()&&Number.isFinite(r.v.duration)&&!r.v.mediaKeys;
  function normal(reason,allowResume=true){
    const r=roll;
    if(!r)return;
    roll=null;
    const {v,m,f,box}=r;
    const p=m.currentTime;
    const resume=allowResume && !m.ended && !r.userPaused;
    r.cleanup();
    m.pause();m.muted=true;
    if(r.started&&sourceOK(r)){
      if(Number.isFinite(p)&&p>0&&Math.abs(p-v.currentTime)>.09 && reason!=='external-seek'){
        try{v.currentTime=Math.min(v.duration,p)}catch{}
      }
      if(resume&&v.paused&&!v.ended)v.play().catch(()=>{});
    }
    box.remove();
    f.active=false;
    idleSince=current();
    if(reason==='problem'||reason==='manual')skip=r.id;
  }
  function begin(v,f,now){
    const m=f.out, root=player();
    if(!m||!root||!f.ready(v)||roll)return;
    const box=document.createElement('div');
    box.id='ahead-screen';
    box.style.cssText='position:absolute;inset:0;z-index:2147483000;background:black;pointer-events:none;opacity:0;overflow:hidden';
    const shadow=box.attachShadow({mode:'open'});
    m.style.cssText='display:block;width:100%;height:100%;object-fit:contain;background:black;pointer-events:none;';
    m.controls=false;m.muted=true;m.playsInline=true;
    m.disablePictureInPicture=true;
    m.playbackRate=v.playbackRate;m.volume=v.volume;
    const t=v.currentTime;
    const r=roll={v,m,f,box,id:key(),src:v.currentSrc,created:now,started:false,edge:t,changed:now,
      fill:true,step:now,expected:t,sync:now,cleanup:()=>{},userPaused:v.paused};
    f.active=true;
    const release=()=>{if(roll===r&&r.started)normal('interaction')};
    const pause=()=>{if(roll===r&&r.started&&m.paused&&!r.userPaused){r.userPaused=true;normal('pause',false)}};
    const checkAd=()=>{if(roll===r&&ad())normal('ad',false)};
    const obs=new MutationObserver(checkAd);
    obs.observe(root,{attributes:true,attributeFilter:['class']});
    v.addEventListener('play',release);
    m.addEventListener('pause',pause);
    r.cleanup=()=>{
      obs.disconnect();
      v.removeEventListener('play',release);
      m.removeEventListener('pause',pause);
    };
    shadow.append(m);root.append(box);
    f.duration(v.duration);
    // Prepare a nearby frame while YouTube keeps playing, then switch at
    // that frame. No seek of the displayed video is required during loading.
    r.cue=r.userPaused?t:t+Math.min(2.2*v.playbackRate,(endAt(m,t)-t)*.6);
    m.currentTime=r.cue;
    requestAnimationFrame(()=>sync(r));
  }
  function sync(r){
    if(roll!==r||r.started)return;
    const {v,m,box}=r,now=current();
    if(!sourceOK(r)||v.paused!==r.userPaused||document.hidden||v.seeking||m.error){
      normal('cancel');return;
    }
    if(now-r.created>8000){normal('problem');return}
    if(r.userPaused){
      // Freeze the visible frame while only the native fetch position moves.
      if(m.seeking||m.readyState<2){requestAnimationFrame(()=>sync(r));return}
      if(!m.paused||Math.abs(m.currentTime-v.currentTime)>.1){normal('cancel');return}
      r.started=true;r.step=now;r.expected=v.currentTime;
      box.style.opacity='1';
      update(r,now);return;
    }
    if(m.paused){
      if(m.seeking||m.readyState<3||v.currentTime<r.cue-.04){
        requestAnimationFrame(()=>sync(r));return;
      }
      if(v.currentTime>r.cue+.10){
        r.cue=v.currentTime+Math.min(2.4*v.playbackRate,(endAt(m,v.currentTime)-v.currentTime)*.65);
        m.currentTime=r.cue;requestAnimationFrame(()=>sync(r));return;
      }
      m.play().then(()=>{if(r===roll)sync(r)}).catch(()=>{if(r===roll)normal('problem')});
      return;
    }
    if(m.seeking||m.readyState<3||Math.abs(v.currentTime-m.currentTime)>.16){
      normal('cancel');return;
    }
    r.started=true;r.step=now;r.expected=v.currentTime;
    v.pause();
    box.style.opacity='1';m.volume=v.volume;m.muted=v.muted;
    if(m.paused){normal('problem');return}
    update(r,now);
  }
  function update(r,now){
    const {v,m,f,box}=r;
    if(!sourceOK(r)||!box.isConnected||m.error||f.failed){
      normal('problem');return;
    }
    if(!r.started){
      if(now-r.created>8500)normal('problem');
      return;
    }
    if(m.ended||m.currentTime>=v.duration-.18){
      normal('end');return;
    }
    if(m.paused!==r.userPaused||!v.paused){normal('interaction',!m.paused);return}
    // Decoding can stall even with a non-empty MSE range. Hand playback
    // back at the displayed frame instead of leaving a frozen overlay.
    if(r.userPaused||r.lastFrame==null||Math.abs(m.currentTime-r.lastFrame)>.03){
      r.lastFrame=m.currentTime;r.progressAt=now;
    }else if(now-r.progressAt>5000){normal('problem');return}
    if(!v.seeking&&Math.abs(v.currentTime-r.expected)>.65){normal('external-seek');return}
    if(v.volume!==m.volume)m.volume=v.volume;
    if(!r.userPaused&&v.muted!==m.muted)m.muted=v.muted;
    if(v.playbackRate!==m.playbackRate)m.playbackRate=v.playbackRate;
    const t=m.currentTime,edge=endAt(m,t),lead=edge-t;
    if(edge>r.edge+.04||edge<r.edge-1){r.changed=now;r.edge=edge}
    const done=edge>=v.duration-.12;
    if(done||lead>=goal){r.fill=false;r.changed=now}
    else if(!r.fill&&lead<goal-8){r.fill=true;r.changed=now}
    // Keep the fetch position behind the last continuous audio/video sample.
    f.retry();
    if(r.fill&&!f.limited&&!done&&!v.seeking&&now-r.step>1450 && lead>.4){
      const limit=Math.min(edge,endAt(v,Math.max(v.currentTime,t)));
      let next=0;
      if(limit>v.currentTime+3&&(now-r.changed>850||limit-v.currentTime>9))next=limit-1.25;
      else if(limit<t+.1&&lead>5&&now-r.changed>3500)next=edge-1.25;
      if(next>0){
        r.expected=Math.min(next,v.duration-.15);
        r.step=now;
        v.currentTime=r.expected;
      }
    }
    if(lead<.1&&now-r.changed>7000&&!done){normal('problem');return}
    // Provide a screen-reader label without drawing a separate control surface.
    if(!r.label||now-r.label>1800){
      r.label=now;
      m.setAttribute('aria-label',(r.userPaused?'Video paused ':'Video playback ')+stamp(t)+', '+stamp(lead)+' ahead, '+m.videoHeight+'p');
    }
  }
  function blocked(v){
    const p=player();
    return !p||!v||ad()||v.ended||v.error||v.mediaKeys||!Number.isFinite(v.duration)||
      p.classList.contains('ytp-live')||p.classList.contains('ytp-settings-shown')||
      p.classList.contains('ytp-miniplayer-active')||p.classList.contains('ytp-player-minimized')||
      !!p.querySelector('.ytp-settings-menu:not([style*="display: none"])[aria-hidden="false"]')||
      !!document.pictureInPictureElement;
  }
  function tick(){
    const now=current(),id=key();
    if(videoId!==id){
      normal('navigation',false);videoId=id;skip='';idleSince=now;lastPlay='';
    }
    if(!id||document.hidden||skip===id){
      if(roll)normal('disabled');
      return;
    }
    const v=main();
    if(blocked(v)){normal('blocked');idleSince=now;return}
    if(roll){update(roll,now);return}
    if(v.seeking||v.readyState<3||!v.videoHeight||lastPlay!==v.currentSrc){
      idleSince=now;lastPlay=v.currentSrc;return;
    }
    if(now-idleSince<(v.paused?1600:4300) || v.duration-v.currentTime<18 || v.clientWidth<250)return;
    if(v.paused?!v.played.length:v.currentTime<1.5)return;
    const f=relay.find(v);
    if(f?.ready(v)&&endAt(v,v.currentTime)>v.currentTime+1)begin(v,f,now);
  }
  function safeTick(){
    try{tick()}catch{if(roll)normal('problem')}
  }
  // Snapshot only when the extension popup asks. Keep the two clocks separate.
  document.addEventListener('ahead-inspect',()=>{
    let info={mode:'idle'};
    try{
      const v=main(),r=roll?.started&&sourceOK(roll)?roll:null;
      if(key()&&v&&!ad()&&Number.isFinite(v.duration)&&v.duration>0){
        const t=(r?r.m:v).currentTime;
        const f=relay.find(v);
        const ready=!!(r||f?.ready(v));
        const mirror=ready&&(r||(!blocked(v)&&skip!==key()));
        const media=mirror?f.out:v;
        const edge=Math.min(v.duration,endAt(media,t));
        const mode=skip===key()?'manual':document.hidden?'hidden':
          blocked(v)||v.duration-t<18?'native':!f?'missing':!ready?'preparing':
          !r?'waiting':edge>=v.duration-.12?'end':!r.fill?'full':f.limited?'limit':
          current()-r.changed>8000?'stalled':'filling';
        info={mode,t,edge,goal:Math.min(goal,v.duration-t),paused:r?r.userPaused:v.paused,
          height:(r?r.m:v).videoHeight,mirror:!!mirror};
      }else if(key())info.mode=ad()?'ad':'unavailable';
    }catch{info={mode:'unavailable'}}
    document.dispatchEvent(new CustomEvent('ahead-snapshot',{detail:JSON.stringify(info)}));
  });
  // During a refill the native video is paused at the fetch position.
  // Consume both halves of a pause keystroke so YouTube won't restart it.
  let pauseKey='';
  const playbackKey=e=>e.key?.toLowerCase()==='k'||e.code==='KeyK'?'KeyK':
    e.key===' '||e.code==='Space'?'Space':'';
  window.addEventListener('keyup',e=>{
    if(e.isTrusted&&pauseKey&&playbackKey(e)===pauseKey){
      pauseKey='';e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  window.addEventListener('blur',()=>{pauseKey=''});
  function interact(e){
    if(!e.isTrusted)return;
    const p=player();
    if(!p||!key())return;
    if(e.type==='keydown'){
      if(e.target?.isContentEditable||e.target?.closest?.('textarea,input,select,[role=textbox]'))return;
      if(!e.repeat)pauseKey='';
      const code=playbackKey(e);
      const pause=code==='KeyK'||(code==='Space'&&
        (p.contains(e.target)||!e.target?.closest?.('button,a,[role=button],[role=menuitem]')));
      if(!e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&pause&&
        (roll?.started||pauseKey===code)){
        e.preventDefault();e.stopImmediatePropagation();
        if(!roll||e.repeat)return;
        const r=roll;
        pauseKey=code;
        // Preserve the loaded range. Seeking the original clock back on each
        // toggle can make YouTube discard the reserve at the browser quota.
        r.userPaused=!r.userPaused;
        r.progressAt=current();
        r.label=0;
        if(r.userPaused){
          r.m.pause();
        }else{
          r.m.muted=r.v.muted;r.m.volume=r.v.volume;
          r.m.play().catch(()=>{if(roll===r&&!r.userPaused)normal('resume')});
        }
        return;
      }
      if(e.altKey&&e.code==='KeyB'&&!e.ctrlKey&&!e.shiftKey){
        e.preventDefault();
        if(skip===key())skip='';
        else{skip=key();normal('manual')}
        idleSince=current();return;
      }
    }else if(!p.contains(e.target))return;
    if((e.type==='keydown'&&e.key?.toLowerCase()==='c'&&!e.ctrlKey&&!e.altKey&&!e.metaKey)||
       (e.type==='pointerdown'&&e.target.closest?.('.ytp-subtitles-button'))){
      skip=key();
    }
    idleSince=current();
    if(roll)normal('interaction');
  }
  // Always yield the original YouTube controls before a user action.
  for(const name of ['pointermove','pointerdown','touchstart','keydown','wheel']){
    window.addEventListener(name,interact,{capture:true,passive:name!=='keydown'});
  }
  document.addEventListener('yt-navigate-start',e=>{
    normal('navigation',false);idleSince=current();
    openingWatch=!!e.detail?.endpoint?.watchEndpoint;
  });
  document.addEventListener('yt-navigate-finish',()=>{openingWatch=false});

  document.addEventListener('visibilitychange',()=>{normal('visibility');idleSince=current()});
  document.addEventListener('fullscreenchange',()=>{normal('fullscreen');idleSince=current()});
  window.addEventListener('pagehide',()=>{normal('exit',false);clearInterval(timer);timer=null});
  window.addEventListener('pageshow',()=>{if(!timer)timer=setInterval(safeTick,400)});
  timer=setInterval(safeTick,400);
})();
