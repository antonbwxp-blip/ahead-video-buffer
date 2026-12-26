(()=>{
  if(window!==top)return;
  chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
    if(msg!=='inspect-buffer'||sender.id!==chrome.runtime.id)return;
    let result=null;
    const read=e=>{
      if(typeof e.detail==='string'&&e.detail.length<512){
        try{result=JSON.parse(e.detail)}catch{}
      }
    };
    document.addEventListener('ahead-snapshot',read,{once:true});
    document.dispatchEvent(new Event('ahead-inspect'));
    document.removeEventListener('ahead-snapshot',read);
    respond(result);
  });
})();
