(() => {
  'use strict';
  const archive = document.getElementById('desk-archive');
  const food = document.getElementById('desk-food');
  const calculator = document.getElementById('calculator');
  const query = document.getElementById('desk-archive-query');
  const archiveCount = document.getElementById('desk-archive-status');
  const files = archive ? [...archive.querySelectorAll('[data-desk-file]')] : [];
  const lower = (value) => value.normalize('NFC').toLocaleLowerCase('ko').trim();
  const menu = document.getElementById('desk-edge-menu');
  const menuToggle = document.getElementById('desk-edge-trigger');
  const menuClose = document.getElementById('desk-edge-close');
  const hover = matchMedia('(hover:hover) and (pointer:fine) and (min-width:768px)');
  let menuMode = null;
  let wasNearEdge = false;
  function setMenu(mode, restore = false) {
    if (!menu || !menuToggle) return;
    menuMode = mode;
    menu.hidden = !mode;
    menuToggle.setAttribute('aria-expanded', String(Boolean(mode)));
    if (mode === 'button') menuClose.focus();
    if (!mode && restore) menuToggle.focus();
  }
  if (menu && menuToggle && menuClose) {
    menuToggle.hidden = false;
    menuToggle.addEventListener('click', () => setMenu(menuMode === 'button' ? null : 'button'));
    menuClose.addEventListener('click', () => setMenu(null, true));
    document.addEventListener('pointermove', event => {
      if (!hover.matches || event.pointerType !== 'mouse' || document.querySelector('.desk-window[open]')) return;
      const nearEdge = event.clientX <= 9;
      if (nearEdge && !wasNearEdge && !menuMode) setMenu('hover');
      wasNearEdge = nearEdge;
      if (menuMode === 'hover' && event.clientX > menu.getBoundingClientRect().right &&
          !menu.contains(document.activeElement)) setMenu(null);
    });
    document.addEventListener('pointerdown', event => {
      if (menuMode && !menu.contains(event.target) && !menuToggle.contains(event.target)) setMenu(null);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menuMode) setMenu(null, menu.contains(document.activeElement));
    });
    menu.addEventListener('pointerleave', () => {
      if (menuMode === 'hover' && !menu.contains(document.activeElement)) setMenu(null);
    });
    menu.addEventListener('focusout', event => {
      if (menuMode === 'hover' && !menu.contains(event.relatedTarget)) setMenu(null);
    });
    hover.addEventListener('change', () => {
      wasNearEdge = false;
      if (menuMode === 'hover') setMenu(null, menu.contains(document.activeElement));
    });
  }
  let restaurantLoaded = false;
  let restaurantBusy = false;

  async function loadRestaurants() {
    if (restaurantLoaded || restaurantBusy) return;
    restaurantBusy = true;
    const status = document.getElementById('desk-food-status');
    const list = document.getElementById('desk-food-list');
    status.textContent = '인허가 목록을 불러오는 중…';
    try {
      const response = await fetch(food.dataset.source, { cache: 'no-cache' });
      if (!response.ok) throw new Error('unavailable');
      const data = await response.json();
      if (!Array.isArray(data.places)) throw new Error('invalid data');
      const today = Date.parse(new Date(Date.now() + 32400000).toISOString().slice(0,10) + 'T00:00:00Z');
      const places = data.places.filter(place => {
        if (!place || typeof place.name !== 'string' || place.kind !== 'restaurant') return false;
        const elapsed = today - Date.parse(place.permitDate + 'T00:00:00Z');
        return elapsed >= 0 && elapsed < 30 * 86400000;
      }).sort((a, b) => b.permitDate.localeCompare(a.permitDate));
      const rows = document.createDocumentFragment();
      for (const place of places.slice(0, 5)) {
        const row = document.createElement('li');
        const name = document.createElement('span');
        const date = document.createElement('time');
        name.textContent = place.name;
        date.dateTime = place.permitDate;
        date.textContent = place.permitDate;
        row.append(name, date);
        rows.append(row);
      }
      list.replaceChildren(rows);
      status.textContent = places.length ? '최근 30일 인허가 ' + places.length + '곳 · 최신순 미리보기' :
        data.updatedAt ? '최근 30일 내 확인된 음식점이 없어요.' : '아직 인허가 데이터를 불러오지 못했어요.';
      restaurantLoaded = true;
    } catch {
      status.textContent = '미리보기를 불러오지 못했어요. 아래에서 전체 목록을 열 수 있어요.';
    } finally {
      restaurantBusy = false;
    }
  }

  query?.addEventListener('input', () => {
    const terms = lower(query.value).split(/\s+/).filter(Boolean);
    let visible = 0;
    files.forEach(file => {
      const value = lower(file.dataset.categories + ' ' + file.textContent);
      file.hidden = !terms.every(term => value.includes(term));
      if (!file.hidden) visible++;
    });
    archiveCount.textContent = visible ? visible + '개 글' : '일치하는 글이 없어요.';
  });

  [archive, food].forEach(dialog => {
    dialog?.addEventListener('keydown', event => {
      if (event.key === 'Escape' && dialog.open) {
        event.preventDefault();
        dialog.close();
      }
    });
  });

  const click = (event) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  document.querySelectorAll('[data-desk-window]').forEach(link => {
    link.addEventListener('click', event => {
      if (!click(event)) return;
      const target = document.getElementById(link.dataset.deskWindow);
      if (!target || typeof target.showModal !== 'function') return;
      event.preventDefault();
      if (target.open) return;
      const restoreTo = menu?.contains(link) ? menuToggle : link;
      setMenu(null);
      target.showModal();
      target.addEventListener('close', () => restoreTo?.focus({ preventScroll: true }), { once: true });
      if (target === food) loadRestaurants();
    });
  });

  if (calculator) {
    document.body.classList.add('desk-enhanced');
    let calculatorOrigin = null;
    calculator.addEventListener('toggle', () => {
      if (!calculator.open && document.activeElement === calculator.querySelector('summary')) {
        if (calculatorOrigin) calculatorOrigin.focus({ preventScroll: true });
      }
    });
    document.querySelectorAll('a[href="#calculator"]').forEach(link => {
      link.addEventListener('click', event => {
        if (!click(event)) return;
        event.preventDefault();
        calculatorOrigin = menu?.contains(link) ? menuToggle : link;
        setMenu(null);
        if (location.hash !== '#calculator') history.pushState(null, '', '#calculator');
        calculator.open = true;
        calculator.querySelector('summary')?.focus({ preventScroll: true });
        calculator.scrollIntoView({ block: 'start' });
      });
    });
  }
})();
