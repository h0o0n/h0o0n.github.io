(() => {
  "use strict";
  const byId=id=>document.getElementById(id);
  function launch(){
    const cover=byId("nt-boot"), art=byId("nt-title-art"), start=byId("nt-title-start");
    const loading=byId("nt-title-loading"), hint=byId("nt-title-hint"), status=byId("nt-title-status");
    if(!cover||!art||!start||!loading||!hint||!status)return;
    let phase="loading";
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    const muted=[];
    for(let node=cover;node.parentElement;node=node.parentElement){
      const parent=node.parentElement;
      for(const sibling of parent.children) {
        if(sibling===node||["HEAD","SCRIPT","STYLE","LINK","NOSCRIPT"].includes(sibling.tagName)||sibling.inert)continue;
        sibling.inert=true;muted.push(sibling);
      }
      if(parent===document.body)break;
    }
    document.documentElement.dataset.titleOpen="true";
    cover.hidden=false;cover.dataset.phase="loading";cover.setAttribute("aria-busy","true");
    function canFocus(){
      if(document.hasFocus())return true;
      try {
        const element=window.frameElement, pane=element?.closest("#mac-restaurant.is-active");
        return Boolean(pane?.contains(window.parent.document.activeElement));
      } catch {return false;}
    }
    if(canFocus())cover.focus({preventScroll:true});
    let settleArt;
    let artTimer;
    const artReady=new Promise(resolve=>{
      const finish=()=>{clearTimeout(artTimer);resolve();};
      settleArt=finish;
      art.addEventListener("load",finish,{once:true});
      art.addEventListener("error",()=>{art.hidden=true;finish();},{once:true});
      artTimer=setTimeout(finish,2500);
      art.src=art.dataset.src;
      if(art.complete&&art.naturalWidth>0)finish();
    });
    function key(event){
      if(phase!=="ready"||(event.key!=="Enter"&&event.key!==" "))return;
      if(event.altKey||event.ctrlKey||event.metaKey||event.target===start)return;
      event.preventDefault();enter();
    }
    function enter(){
      if(phase!=="ready")return;
      phase="leaving";cover.dataset.phase="leaving";
      function close(){
        phase="done";
        cover.hidden=true;
        delete document.documentElement.dataset.titleOpen;
        clearTimeout(artTimer);settleArt?.();
        for(const sibling of muted)sibling.inert=false;
        window.removeEventListener("keydown",key);
        const focus=byId("nt-village-canvas");
        const visible=focus?.getClientRects().length?focus:document.querySelector("#new-table [data-view=reviews]");
        if(canFocus())visible?.focus({preventScroll:true});
      }
      if(motion.matches)close();else setTimeout(close,310);
    }
    window.addEventListener("keydown",key);
    start.addEventListener("click",enter);
    cover.addEventListener("click",event=>{if(!event.target.closest("button"))enter();});
    function ready(reviewState){
      if(phase!=="loading")return;
      if(reviewState==="failed")status.textContent="방문 기록 연결 없이 시작할 수 있어요";
      artReady.then(()=>{
        if(phase!=="loading")return;
        phase="ready";cover.dataset.phase=phase;cover.setAttribute("aria-busy","false");
        start.hidden=false;loading.hidden=true;hint.hidden=false;
        if(canFocus())start.focus({preventScroll:true});
      });
    }
    return {ready};
  }
  window.newTableTitle={launch};
})();