(() => {
  'use strict';
  window.mountDesktopMission = ({ desktop, dock, windows, closeMenus, open, cancelMinimize, reducedMotion }) => {
    const panel = document.getElementById('mission-panel');
    const shade = document.getElementById('mission-shade');
    const grid = document.getElementById('mission-grid');
    const summary = document.getElementById('mission-summary');
    const empty = document.getElementById('mission-empty');
    const closeButton = document.getElementById('mission-close');
    if (!panel || !shade || !grid || !closeButton) return null;
    const outside = [...desktop.querySelectorAll('.mac-menubar,.mac-desktop-icons,.mac-dock')];
    const names = { finder:'Finder', calculator:'계산기', restaurant:'신상맛집', browser:'브라우저', about:'이 바탕화면에 관하여' };
    const icons = { finder:'▤', calculator:'▦', restaurant:'⌖', browser:'◉', about:'⌘' };
    let state = null;
    let pendingClose = null;
    const noMotion = () => reducedMotion.matches || typeof Element.prototype.animate !== 'function';
    function animate(node,frames,options) {
      if (noMotion()) return null;
      try { return node.animate(frames,options); } catch { return null; }
    }
    function cancel(entry) {
      if (entry.motion) entry.motion.cancel();
      entry.motion=null;
    }
    function profile(w, key) {
      const title = w.node.querySelector('h2')?.textContent?.trim();
      const label = title || names[key] || key;
      const button = document.createElement('button');
      button.type='button';
      button.className='mission-card';
      button.dataset.missionPick=key;
      button.setAttribute('aria-label',label+' 창으로 전환');
      const stage = document.createElement('span');
      stage.className='mission-plate';
      stage.setAttribute('aria-hidden','true');
      const bar = document.createElement('span');
      bar.className='mission-caption';
      const icon = document.createElement('span');
      icon.className='mission-glyph';
      icon.setAttribute('aria-hidden','true');
      icon.textContent=icons[key] || '◈';
      const name=document.createElement('span');
      name.className='mission-app-name';
      name.textContent=label;
      bar.append(icon,name);
      if (w.node.hidden) {
        const mark=document.createElement('span');
        mark.className='mission-min-label';
        mark.textContent='최소화됨';
        bar.append(mark);
      }
      button.append(stage,bar);
      button.addEventListener('click',()=>close(key));
      return {key,w,button,stage,hidden:w.node.hidden,inert:w.node.inert,
        originalTransform:w.node.style.transform, motion:null, transform:''};
    }
    function layout(animateEntry = false) {
      if(!state || pendingClose) return;
      for(const entry of state.entries) {
        const node=entry.w.node;
        cancel(entry);
        node.style.transform='none';
        const a=node.getBoundingClientRect(),b=entry.stage.getBoundingClientRect();
        if(!a.width || !a.height || !b.width || !b.height)continue;
        const ratio=Math.min(b.width/a.width,b.height/a.height,.78);
        const left=b.left+(b.width-a.width*ratio)/2;
        const top=b.top+(b.height-a.height*ratio)/2;
        entry.transform='translate3d('+(left-a.left)+'px,'+(top-a.top)+'px,0) scale('+ratio+')';
        node.style.transform=entry.transform;
        if(animateEntry)entry.motion=animate(node,[{transform:'none',opacity:entry.hidden ? .25 : 1},{transform:entry.transform,opacity:1}],{
          duration:380,easing:'cubic-bezier(.2,.75,.2,1)'
        });
      }
    }
    function show(trigger) {
      if(state || pendingClose)return;
      closeMenus();
      const entries=[...windows.entries()].filter(([,w])=>w.open).sort((a,b)=>b[1].z-a[1].z).map(([key,w])=>profile(w,key));
      state={entries,trigger,previous:document.activeElement};
      grid.dataset.count=String(entries.length);
      grid.replaceChildren(...entries.map(entry=>entry.button));
      summary.textContent=entries.length?'열린 창 '+entries.length+'개':'열린 창 없음';
      empty.hidden=entries.length!==0;
      panel.hidden=false;shade.hidden=false;
      desktop.classList.add('is-mission-control');
      outside.forEach(node=>{node.inert=true;});
      for(const e of entries){
        cancelMinimize(e.w);
        e.w.node.hidden=false;
        e.w.node.inert=true;
        e.w.node.classList.add('mission-preview');
      }
      layout(true);
      (entries[0]?.button || closeButton).focus({preventScroll:true});
    }
    function close(key = null) {
      if (pendingClose) return pendingClose;
      if (!state) return Promise.resolve();
      const current=state;
      const chosen=current.entries.find(e=>e.key===key);
      const tasks=[];
      panel.classList.add('mission-exiting');
      chosen?.w.node.classList.add('mission-target');
      for(const e of current.entries){
        cancel(e);
        const coords=e.transform || 'none';
        const frames=e===chosen ? [{transform:coords,opacity:1},{transform:'none',opacity:1}]
          : [{transform:coords,opacity:1},{transform:coords,opacity:0}];
        const animation=animate(e.w.node,frames,{duration:e===chosen?320:180,easing:'cubic-bezier(.2,.75,.2,1)',fill:'both'});
        e.motion=animation;
        if(animation)tasks.push(animation.finished.catch(()=>{}));
      }
      pendingClose=Promise.all(tasks).then(()=>{
        for(const e of current.entries){
          cancel(e);
          e.w.node.style.transform=e.originalTransform;
          e.w.node.classList.remove('mission-preview','mission-target');
          e.w.node.inert=e.inert;
          e.w.node.hidden=e.hidden;
        }
        outside.forEach(node=>{node.inert=false;});
        panel.hidden=true;shade.hidden=true;
        panel.classList.remove('mission-exiting');
        desktop.classList.remove('is-mission-control');
        grid.replaceChildren();
        state=null;pendingClose=null;
        if(key && windows.has(key))open(key);
        else {
          const button = current.trigger && !current.trigger.closest('.mac-popover') ? current.trigger :
            dock.querySelector('[data-mission]') || current.previous;
          button?.focus({preventScroll:true});
        }
      });
      return pendingClose;
    }
    document.querySelectorAll('[data-mission]').forEach(button=>button.addEventListener('click',()=>show(button)));
    closeButton.addEventListener('click',()=>close());
    empty?.querySelectorAll('[data-mission-launch]').forEach(button=>button.addEventListener('click',()=>close(button.dataset.missionLaunch)));
    panel.addEventListener('click',event=>{if(event.target===panel||event.target===grid)close();});
    let resizeFrame=0;
    const reflow = ()=>{
      if(!state)return;
      cancelAnimationFrame(resizeFrame);
      resizeFrame=requestAnimationFrame(()=>layout());
    };
    window.addEventListener('resize',reflow);
    panel.addEventListener('scroll',reflow,{passive:true});
    document.addEventListener('keydown',event=>{
      if(event.shiftKey && event.key==='F3') {
        if(!state && event.target?.closest?.('input,textarea,[contenteditable]'))return;
        event.preventDefault();event.stopPropagation();
        if(state)close();else show(dock.querySelector('[data-mission]'));
        return;
      }
      if(!state)return;
      if(event.key==='Escape'){
        event.preventDefault();event.stopPropagation();close();return;
      }
      if(event.key==='Tab'){
        const focusables=[...panel.querySelectorAll('button')].filter(x=>!x.closest('[hidden]'));
        if(!focusables.length)return;
        const first=focusables[0],last=focusables.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
      if(/^Arrow/.test(event.key) && event.target?.matches('.mission-card')){
        const cards=[...grid.querySelectorAll('.mission-card')], index=cards.indexOf(event.target);
        const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length || 1;
        const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[event.key];
        event.preventDefault();cards[Math.max(0, Math.min(cards.length-1,index+delta))]?.focus();
      }
    },true);
    return { close, isOpen:()=>Boolean(state) };
  };
})();
