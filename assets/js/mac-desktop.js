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
    activeName.textContent = front?.node.dataset.name ?? 'Finder';
    windows.forEach((w,k) => w.node.classList.toggle('is-active', k === active));
    dock.querySelectorAll('[data-dock]').forEach(link => {
      const state = windows.get(link.dataset.dock);
      link.classList.toggle('is-running', Boolean(state?.open));
    });
  }
  function activate(w) {
    if (w.node.hidden) return;
    if (mobile.matches) {
      windows.forEach(item => { if (item !== w && item.open) item.node.hidden = true; });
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
    w.node.querySelector('[data-control=max]').setAttribute('aria-pressed', String(on));
    if (!on) keepVisible(w.node);
  }
  function hide(w, mode, returnFocus = false) {
    if (!w || w.node.hidden) return;
    w.node.hidden = true;
    if (mode === 'close') {
      w.open = false;
      w.node.classList.remove('is-max');
      w.node.querySelector('[data-control=max]').setAttribute('aria-pressed','false');
    }
    refresh();
    if (returnFocus) {
      const candidate = w.launcher;
      const target = candidate?.isConnected && !candidate.closest('[hidden]') ? candidate :
        dock.querySelector('[data-dock="'+w.node.dataset.window+'"]') || dock;
      target.focus({preventScroll:true});
    }
  }
  function operate(w, action, focus) {
    if (!w || w.node.hidden) return;
    if (action === 'max') maximize(w);
    else hide(w, action, focus);
  }
  const normalClick = (event) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  icons.forEach(link => {
    const key = link.dataset.desktopIcon;
    link.addEventListener('click', event => {
      if (!normalClick(event)) return;
      event.preventDefault();
      select(key);
      if (coarse.matches || event.detail === 0) open(key, link);
    });
    link.addEventListener('dblclick', event => {
      if (!normalClick(event) || coarse.matches) return;
      event.preventDefault();
      open(key, link);
    });
    link.addEventListener('keydown', event => {
      if (event.key === ' ') { event.preventDefault(); select(key); open(key, link); }
    });
  });
  desktop.querySelectorAll('[data-open]').forEach(link => link.addEventListener('click', event => {
    if (!normalClick(event)) return;
    event.preventDefault();
    closeMenus(); open(link.dataset.open, link);
  }));
  desktop.querySelectorAll('[data-desktop]').forEach(button => button.addEventListener('click', () => {
    closeMenus();
    windows.forEach(w => { w.node.hidden = true; });
    select(null); refresh();
    const focus = button.closest('.mac-popover') ? dock.querySelector('[data-desktop]') : button;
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
  desktop.querySelector('[data-restore]').addEventListener('click', () => {
    closeMenus(); const last = [...windows.values()].filter(w => w.open).sort((a,b) => a.z-b.z);
    if (!last.length) return;
    if (mobile.matches) open(last.at(-1).node.dataset.window);
    else last.forEach(w => open(w.node.dataset.window));
  });
  desktop.addEventListener('pointerdown', event => {
    if (!event.target.closest('.mac-menu')) closeMenus();
    if (event.target.matches('.mac-wallpaper') || event.target === desktop) select(null);
  });
  desktop.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const menu = menus.find(m => m.open);
    if (menu) { closeMenus(); menu.querySelector('summary').focus(); return; }
    if (active && event.target.closest('.mac-window')) hide(windows.get(active), 'min', true);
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
    const tab = document.getElementById('mac-article-tab');
    tab.href = url.href; tab.hidden = false;
    const article = document.querySelector('#mac-browser iframe');
    if (link.dataset.previewMarkup) {
      article.srcdoc = link.dataset.previewMarkup;
    } else {
      article.removeAttribute('srcdoc');
      article.src = url.href;
    }
    open('browser', link);
  }));
  function checkHash(focus = false) {
    const key = { '#calculator':'calculator', '#finder':'finder', '#new-table':'restaurant' }[location.hash];
    if (key) open(key, null, { focus });
  }
  window.addEventListener('hashchange', () => checkHash(true));
  checkHash();
})();
