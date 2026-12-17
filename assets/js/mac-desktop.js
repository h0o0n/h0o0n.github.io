(() => {
  'use strict';
  const desktop = document.getElementById('mac-desktop');
  if (!desktop) return;
  const windows = new Map([...desktop.querySelectorAll('[data-window]')].map(node => [node.dataset.window, { node, open: false, z: 0, launcher: null }]));
  const activeName = document.getElementById('mac-active-name');
  const menus = [...desktop.querySelectorAll('.mac-menu')];
  const icons = [...desktop.querySelectorAll('[data-desktop-icon]')];
  const dock = document.getElementById('mac-dock');
  const mobile = matchMedia('(max-width:740px)');
  const coarse = matchMedia('(pointer:coarse)');
  const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)');
  const appearance = desktop.querySelector('[data-appearance-toggle]');
  function paintAppearance() {
    const night = document.documentElement.dataset.deskMode === 'night';
    appearance?.setAttribute('aria-pressed', String(night));
    if (appearance) appearance.title = night ? '낮 모드로 전환' : '밤 모드로 전환';
  }
  appearance?.addEventListener('click', () => {
    window.DesktopAppearance?.toggle();
    const trigger = appearance.closest('.mac-menu')?.querySelector('summary');
    closeMenus();
    trigger?.focus({preventScroll:true});
  });
  window.addEventListener('desktop-appearance', paintAppearance);
  paintAppearance();
  const designerKey = 'h0o0n-designer-mode';
  const designerToggle = desktop.querySelector('[data-designer-toggle]');
  const designerHint = desktop.querySelector('.mac-designer-hint');
  const restaurantFrame = windows.get('restaurant')?.node.querySelector('iframe');
  let designerMode = false;
  try { designerMode = localStorage.getItem(designerKey) === 'on'; } catch {}
  function syncDesigner() {
    designerToggle?.setAttribute('aria-pressed', String(designerMode));
    if (designerHint) designerHint.hidden = !designerMode;
    if (restaurantFrame?.hasAttribute('src')) {
      restaurantFrame.contentWindow?.postMessage({ type:'h0o0n:design-mode', enabled:designerMode }, location.origin);
    }
  }
  function setDesigner(enabled) {
    designerMode = enabled;
    try { localStorage.setItem(designerKey, enabled ? 'on' : 'off'); } catch {}
    syncDesigner();
  }
  designerToggle?.addEventListener('click', () => {
    setDesigner(!designerMode);
    if (!designerMode || !windows.get('restaurant')?.node.hidden) {
      const trigger = designerToggle.closest('.mac-menu')?.querySelector('summary');
      closeMenus();
      trigger?.focus({preventScroll:true});
    }
  });
  restaurantFrame?.addEventListener('load', syncDesigner);
  window.addEventListener('storage', event => {
    if (event.key === designerKey) {
      designerMode = event.newValue === 'on';
      syncDesigner();
    }
  });
  window.addEventListener('message', event => {
    if (event.origin === location.origin && event.source === restaurantFrame?.contentWindow &&
        event.data?.type === 'h0o0n:design-mode-off') {
      setDesigner(false);
      desktop.querySelector('#mac-system-menu summary')?.focus({preventScroll:true});
    }
  });
  syncDesigner();
  let selected = null, active = null, z = 20;
  const clock = document.getElementById('mac-clock');
  const dateFormat = new Intl.DateTimeFormat('ko-KR', { month:'numeric', day:'numeric', weekday:'short' });
  const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour:'2-digit', minute:'2-digit', hour12:false });
  function tick() {
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = dateFormat.format(now) + '  ' + timeFormat.format(now);
  }
  tick();
  window.setInterval(tick, 15000);

  const closeMenus = except => menus.forEach(menu => { if (menu !== except) menu.open = false; });
  menus.forEach(menu => menu.addEventListener('toggle', () => { if (menu.open) closeMenus(menu); }));
  const select = key => {
    selected = key;
    icons.forEach(link => link.classList.toggle('is-selected', link.dataset.desktopIcon === key));
  };
  function refresh() {
    const front = [...windows.values()].filter(w => !w.node.hidden).sort((a,b) => b.z-a.z)[0];
    active = front?.node.dataset.window ?? null;
    activeName.textContent = front?.node.dataset.name ?? '';
    windows.forEach((w,k) => w.node.classList.toggle('is-active', k === active));
    dock.querySelectorAll('[data-dock]').forEach(link => {
      const state = windows.get(link.dataset.dock);
      link.classList.toggle('is-running', Boolean(state?.open));
    });
  }
  function activate(w) {
    if (w.node.hidden) return;
    if (mobile.matches) {
      windows.forEach(item => { if (item !== w && item.open) { cancelMinimize(item); item.node.hidden = true; } });
    }
    if (z >= 8000) {
      const ordered = [...windows.values()].sort((a,b) => a.z-b.z);
      z = 20;
      ordered.forEach(item => { item.z = ++z; item.node.style.zIndex = item.z; });
    }
    w.node.style.zIndex = w.z = ++z;
    refresh();
  }
  function open(key, launcher, options = {}) {
    const w = windows.get(key);
    if (!w) return;
    cancelMinimize(w);
    if (launcher?.matches('a,button') && !launcher.closest('.mac-popover')) w.launcher = launcher;
    w.open = true;
    w.node.hidden = false;
    const frame = w.node.querySelector('iframe[data-src]');
    if (frame && !frame.getAttribute('src') && !frame.hasAttribute('srcdoc')) frame.src = frame.dataset.src;
    activate(w);
    if (options.focus !== false) w.node.querySelector('.mac-titlebar h2')?.focus({preventScroll:true});
  }
  function maximize(w) {
    const on = w.node.classList.toggle('is-max');
    w.node.querySelector('[data-control=max]')?.setAttribute('aria-pressed', String(on));
    if (!on) keepVisible(w.node);
  }
  function cancelMinimize(w) {
    if (!w.motion) return;
    const motion = w.motion;
    w.motion = null;
    motion.cancel();
    w.node.classList.remove('is-minimizing');
  }
  function hide(w, mode, returnFocus = false) {
    if (!w || w.node.hidden) return;
    cancelMinimize(w);
    w.node.hidden = true;
    if (mode === 'close') {
      w.open = false;
      w.node.classList.remove('is-max');
      w.node.querySelector('[data-control=max]')?.setAttribute('aria-pressed','false');
    }
    refresh();
    if (returnFocus) {
      const candidate = w.launcher;
      const target = candidate?.isConnected && !candidate.closest('[hidden]') ? candidate :
        dock.querySelector('[data-dock="'+w.node.dataset.window+'"]') || dock;
      target.focus({preventScroll:true});
    }
  }
  function minimize(w, focus) {
    if (!w || w.node.hidden || w.motion) return;
    if (reducedMotion.matches || typeof w.node.animate !== 'function') {
      hide(w,'min',focus);
      return;
    }
    const target = dock.querySelector('[data-dock="'+w.node.dataset.window+'"]');
    const a = w.node.getBoundingClientRect(), b = target?.getBoundingClientRect();
    if (!b || !a.width || !a.height) { hide(w,'min',focus); return; }
    const shrink = mobile.matches ? .09 : .045;
    const dx=b.left+b.width/2-a.left-a.width*shrink/2;
    const dy=b.top+b.height/2-a.top-a.height*shrink/2;
    const ease = (x,y,sx,sy) => 'translate3d('+x+'px,'+y+'px,0) scale('+sx+','+sy+')';
    const shape = (l,r) => 'polygon(0% 0%,100% 0%,'+r+'% 100%,'+l+'% 100%)';
    w.node.classList.add('is-minimizing');
    let animation;
    try {
      animation=w.node.animate([
        {offset:0,transform:ease(0,0,1,1),clipPath:shape(0,100),opacity:1},
        {offset:.36,transform:ease(dx*.25,dy*.38,.77,.73),clipPath:shape(16,84),opacity:1},
        {offset:.72,transform:ease(dx*.79,dy*.81,.35,.31),clipPath:shape(33,67),opacity:.87},
        {offset:1,transform:ease(dx,dy,shrink,shrink),clipPath:shape(45,55),opacity:.12}
      ],{duration:mobile.matches ? 245 : 460,easing:'cubic-bezier(.22,.75,.28,1)',fill:'both'});
    } catch {
      w.node.classList.remove('is-minimizing');
      hide(w,'min',focus);
      return;
    }
    w.motion = animation;
    animation.finished.then(()=>{
      if(w.motion!==animation)return;
      hide(w,'min',focus);
      if (target) {
        target.classList.remove('mac-dock-catch');
        window.requestAnimationFrame(()=> {
          target.classList.add('mac-dock-catch');
          target.addEventListener('animationend',()=>target.classList.remove('mac-dock-catch'),{once:true});
        });
      }
    }).catch(()=>{});
  }
  function operate(w, action, focus) {
    if (!w || w.node.hidden) return;
    if (action === 'max') { cancelMinimize(w); maximize(w); }
    else if (action === 'min') minimize(w,focus);
    else hide(w, action, focus);
  }
  const normalClick = (event) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

  const iconSpace = desktop.querySelector('.mac-desktop-icons');
  const storageKey = 'h0o0n.desktop.icons.v1';
  const formats = ['desktop','mobile'];
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch {}
  if (!saved || typeof saved !== 'object') saved = {};
  const placements = Object.fromEntries(formats.map(mode => [mode, Object.create(null)]));
  for (const mode of formats) {
    for (const icon of icons) {
      const key = icon.dataset.desktopIcon;
      const value = saved[mode]?.[key];
      if (Array.isArray(value) && value.length === 2 &&
          value.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) placements[mode][key] = value;
    }
  }
  const format = () => mobile.matches ? 'mobile' : 'desktop';
  const savePlacements = () => {
    try { localStorage.setItem(storageKey, JSON.stringify(placements)); } catch {}
  };
  const maxPosition = (item, rect) => ({
    x: Math.max(0, rect.width - item.offsetWidth - 8),
    y: Math.max(0, rect.height - item.offsetHeight - 5)
  });
  const bound = (x, limit) => Math.max(0, Math.min(limit, x));
  const placeIcon = (item,x,y) => {
    item.style.right = 'auto';
    item.style.left = x + 'px';
    item.style.top = y + 'px';
  };
  function renderIcons() {
    const rect = iconSpace.getBoundingClientRect();
    for (const icon of icons) {
      const item = icon.parentElement;
      const value = placements[format()][icon.dataset.desktopIcon];
      if (!value) {
        for (const prop of ['left','right','top']) item.style.removeProperty(prop);
      } else {
        const max = maxPosition(item,rect);
        placeIcon(item, value[0] * max.x, value[1] * max.y);
      }
    }
  }
  function commitIcon(icon,x,y) {
    const item = icon.parentElement, rect = iconSpace.getBoundingClientRect();
    const max = maxPosition(item,rect), key = icon.dataset.desktopIcon;
    const wanted = [bound(x,max.x),bound(y,max.y)];
    const other = icons.filter(candidate => candidate !== icon).map(candidate => {
      const b = candidate.parentElement.getBoundingClientRect();
      return [b.left - rect.left,b.top - rect.top,b.right - rect.left,b.bottom - rect.top];
    });
    const overlaps = ([left,top]) => other.some(([x1,y1,x2,y2]) =>
      left < x2 && top < y2 && left + item.offsetWidth > x1 && top + item.offsetHeight > y1);
    let next = wanted;
    if (overlaps(wanted)) {
      let nearest = null, distance = Infinity;
      for (let dx = -132; dx <= 132; dx += 12) {
        for (let dy = -132; dy <= 132; dy += 12) {
          if (dx*dx + dy*dy >= distance) continue;
          const choice = [bound(wanted[0] + dx,max.x),bound(wanted[1] + dy,max.y)];
          if (!overlaps(choice)) {
            nearest = choice; distance = dx*dx + dy*dy;
          }
        }
      }
      if (nearest) next = nearest;
    }
    placements[format()][key] = [max.x ? next[0]/max.x : 0,max.y ? next[1]/max.y : 0];
    placeIcon(item,...next);
    savePlacements();
  }
  renderIcons();
  let resizeFrame = 0;
  window.addEventListener('resize', () => {
    window.cancelAnimationFrame(resizeFrame);
    resizeFrame = window.requestAnimationFrame(renderIcons);
  });
  desktop.querySelectorAll('[data-reset-icons]').forEach(resetIcons => resetIcons.addEventListener('click', () => {
    placements[format()] = Object.create(null);
    savePlacements();
    renderIcons();
    closeMenus();
    resetIcons.closest('details')?.querySelector('summary')?.focus({preventScroll:true});
  }));

  icons.forEach(link => {
    const key = link.dataset.desktopIcon, item = link.parentElement;
    let pointer = null, suppressClicksUntil = 0;
    link.addEventListener('dragstart', event => event.preventDefault());
    link.addEventListener('pointerdown', event => {
      if (!event.isPrimary || !normalClick(event)) return;
      const rect = iconSpace.getBoundingClientRect();
      const origin = item.getBoundingClientRect();
      pointer = { id:event.pointerId, x:event.clientX, y:event.clientY,
        offsetX:origin.left-rect.left, offsetY:origin.top-rect.top, moved:false };
      suppressClicksUntil = 0;
      link.setPointerCapture(event.pointerId);
    });
    link.addEventListener('pointermove', event => {
      if (!pointer || pointer.id !== event.pointerId) return;
      if (event.pointerType === 'mouse' && !(event.buttons & 1)) { pointer = null; return; }
      const dx = event.clientX-pointer.x, dy = event.clientY-pointer.y;
      if (!pointer.moved) {
        if (Math.hypot(dx,dy) < 5) return;
        pointer.moved = true;
        item.classList.add('is-icon-dragging');
        select(key);
      }
      const max = maxPosition(item,iconSpace.getBoundingClientRect());
      placeIcon(item,bound(pointer.offsetX+dx,max.x),bound(pointer.offsetY+dy,max.y));
    });
    const stop = (event,commit) => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const move = pointer; pointer = null;
      item.classList.remove('is-icon-dragging');
      if (!move.moved) return;
      suppressClicksUntil = performance.now()+350;
      if (commit) commitIcon(link,move.offsetX+event.clientX-move.x,move.offsetY+event.clientY-move.y);
      else renderIcons();
    };
    link.addEventListener('pointerup', event => stop(event,true));
    link.addEventListener('pointercancel', event => stop(event,false));
    link.addEventListener('lostpointercapture', event => stop(event,false));
    link.addEventListener('click', event => {
      if (!normalClick(event)) return;
      event.preventDefault();
      if (performance.now() < suppressClicksUntil && event.detail > 0) return;
      select(key);
      if (coarse.matches || event.detail === 0) open(key, link);
    });
    link.addEventListener('dblclick', event => {
      if (!normalClick(event) || coarse.matches) return;
      event.preventDefault();
      if (performance.now() < suppressClicksUntil) return;
      open(key, link);
    });
    link.addEventListener('keydown', event => {
      if (event.key === ' ') { event.preventDefault(); select(key); open(key, link); return; }
      const vectors = {ArrowLeft:[-18,0],ArrowRight:[18,0],ArrowUp:[0,-18],ArrowDown:[0,18]};
      if (!event.shiftKey || !vectors[event.key]) return;
      event.preventDefault();
      const [dx,dy] = vectors[event.key];
      const rect = iconSpace.getBoundingClientRect(), origin = item.getBoundingClientRect();
      select(key);
      commitIcon(link,origin.left - rect.left + dx,origin.top - rect.top + dy);
    });
  });
  desktop.querySelectorAll('[data-open]').forEach(link => link.addEventListener('click', event => {
    if (!normalClick(event)) return;
    event.preventDefault();
    closeMenus(); open(link.dataset.open, link);
  }));
  desktop.querySelectorAll('[data-desktop]').forEach(button => button.addEventListener('click', () => {
    closeMenus();
    windows.forEach(w => { cancelMinimize(w); w.node.hidden = true; });
    select(null); refresh();
    const focus = button.closest('.mac-menu')?.querySelector('summary') || button;
    focus?.focus({preventScroll:true});
  }));
  desktop.querySelector('[data-selected-open]').addEventListener('click', () => {
    closeMenus();
    open(selected || 'finder', icons.find(x => x.dataset.desktopIcon === selected));
  });
  desktop.querySelectorAll('[data-current]').forEach(button => button.addEventListener('click', () => {
    const w = windows.get(active), action = button.dataset.current;
    closeMenus();
    operate(w, action, true);
    if (action === 'max' && w) w.node.querySelector('h2').focus({preventScroll:true});
  }));
  desktop.querySelectorAll('[data-restore]').forEach(button => button.addEventListener('click', () => {
    closeMenus(); const last = [...windows.values()].filter(w => w.open).sort((a,b) => a.z-b.z);
    if (!last.length) return;
    if (mobile.matches) open(last.at(-1).node.dataset.window);
    else last.forEach(w => open(w.node.dataset.window));
  }));
  desktop.addEventListener('pointerdown', event => {
    if (!event.target.closest('.mac-menu')) closeMenus();
    if (event.target.matches('.mac-wallpaper') || event.target === desktop) select(null);
  });
  desktop.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const menu = menus.find(m => m.open);
    if (menu) { closeMenus(); menu.querySelector('summary').focus(); return; }
    if (active && event.target.closest('.mac-window')) minimize(windows.get(active), true);
    else select(null);
  });

  function position(node, x, y) {
    const d = desktop.getBoundingClientRect();
    const bar = desktop.querySelector('.mac-menubar').offsetHeight;
    const width = node.offsetWidth;
    node.style.left = Math.min(Math.max(6, x), Math.max(6, d.width-width-6)) + 'px';
    node.style.top = Math.min(Math.max(bar + 4, y), Math.max(bar + 4, d.height - 130)) + 'px';
  }
  function keepVisible(node) {
    if (node.hidden || node.classList.contains('is-max') || mobile.matches) return;
    const bounds = node.getBoundingClientRect();
    if (bounds.right > desktop.clientWidth || bounds.top + 50 > desktop.clientHeight) position(node,bounds.left,bounds.top);
  }
  windows.forEach(w => {
    const node = w.node, bar = node.querySelector('[data-drag]');
    node.addEventListener('pointerdown', () => activate(w));
    node.addEventListener('focusin', () => { if (active !== node.dataset.window) activate(w); });
    node.querySelectorAll('[data-control]').forEach(button => button.addEventListener('click', () => operate(w, button.dataset.control, true)));
    let drag = null;
    bar.addEventListener('pointerdown', event => {
      if (mobile.matches || event.button !== 0 || node.classList.contains('is-max') ||
          event.target.closest('button,input,a,label,form')) return;
      const rect = node.getBoundingClientRect();
      drag = { id:event.pointerId, x:event.clientX-rect.left, y:event.clientY-rect.top };
      bar.setPointerCapture(event.pointerId);
      node.classList.add('mac-dragging');
    });
    bar.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      position(node,event.clientX-drag.x,event.clientY-drag.y);
    });
    ['pointerup','pointercancel','lostpointercapture'].forEach(name => bar.addEventListener(name, () => {
      drag = null;
      node.classList.remove('mac-dragging');
    }));
    bar.addEventListener('dblclick', event => {
      if (!event.target.closest('button,input,a,label,form')) maximize(w);
    });
  });
  window.addEventListener('resize', () => windows.forEach(w => keepVisible(w.node)));
  mobile.addEventListener('change', () => { const w = windows.get(active); if (w) activate(w); });

  const files = [...desktop.querySelectorAll('[data-file]')];
  const query = document.getElementById('mac-search');
  const emptyMessage = document.getElementById('mac-file-empty');
  let view = 'all';
  const lower = value => value.normalize('NFC').trim().toLocaleLowerCase('ko');
  function filter() {
    const words = lower(query.value).split(/\s+/).filter(Boolean);
    let count = 0;
    files.forEach((item,index) => {
      const searchable = lower(item.textContent + ' ' + item.dataset.category);
      item.hidden = (view === 'recent' && index >= 8) || !words.every(word => searchable.includes(word));
      if (!item.hidden) count++;
    });
    document.getElementById('mac-file-status').textContent = count + '개 항목';
    emptyMessage.hidden = count > 0;
    emptyMessage.textContent = files.length ? '일치하는 글이 없어요.' : '공개된 글이 아직 없어요.';
  }
  query.addEventListener('input', filter);
  desktop.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    view = button.dataset.view;
    desktop.querySelectorAll('[data-view]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    filter();
  }));
  desktop.querySelectorAll('[data-post]').forEach(link => link.addEventListener('click', event => {
    if (!normalClick(event)) return;
    const url = new URL(link.href, location.href);
    if (!(url.origin === location.origin || url.origin === 'https://h0o0n.github.io') ||
        !url.pathname.includes('/posts/')) return;
    event.preventDefault();
    document.getElementById('browser-title').textContent = link.dataset.post;
    document.getElementById('mac-article-address').textContent = url.pathname;
    const article = document.querySelector('#mac-browser iframe');
    if (link.dataset.previewMarkup) {
      article.srcdoc = link.dataset.previewMarkup;
    } else {
      article.removeAttribute('srcdoc');
      article.src = url.href;
    }
    open('browser', link);
  }));
  function checkHash({ focus = false, allowRestaurant = false } = {}) {
    const key = { '#calculator':'calculator', '#finder':'finder', '#new-table':'restaurant' }[location.hash];
    if (key && (key !== 'restaurant' || allowRestaurant)) open(key, null, { focus });
  }
  window.addEventListener('hashchange', () => checkHash({ focus:true, allowRestaurant:true }));
  checkHash();
})();
