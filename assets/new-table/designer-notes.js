(() => {
  'use strict';
  const notes = document.getElementById('nt-design-notes');
  if (!notes) return;
  const key = 'h0o0n-designer-mode';
  const copy = document.getElementById('nt-design-copy');
  const locate = document.getElementById('nt-design-locate');
  const points = {
    city: {
      target:'nt-town-cities',
      text:'가게 이름을 고르기 전에 갈 곳부터 정할 수 있게 도시를 위에 뒀어요. 버튼 옆 숫자는 도시마다 볼 수 있는 가게 수예요.'
    },
    map: {
      target:'nt-village-screen',
      text:'지도 위 간판을 누르면 가게에 들어가요. 화면 안의 건물이 곧 버튼이라, 후기 카드만 보는 대신 마을을 걸으며 고를 수 있어요.'
    },
    list: {
      target:'nt-town-directory',
      text:'가게를 빨리 찾는 날에는 굳이 캐릭터를 움직일 필요 없어요. 같은 가게를 목록에서도 열 수 있게 두 가지 길을 남겼어요.'
    }
  };
  const buttons = [...notes.querySelectorAll('[data-design-note]')];
  let target;
  function select(name) {
    const point = points[name];
    if (!point) return;
    target?.removeAttribute('data-design-focus');
    target = document.getElementById(point.target);
    target?.setAttribute('data-design-focus','');
    copy.textContent = point.text;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.designNote === name)));
  }
  function show(enabled) {
    if (notes.hidden === !enabled) return;
    notes.hidden = !enabled;
    if (enabled) select('city');
    else target?.removeAttribute('data-design-focus');
  }
  buttons.forEach(button => button.addEventListener('click', () => select(button.dataset.designNote)));
  locate.addEventListener('click', () => {
    if (!target || !target.getClientRects().length) return;
    const control = target.querySelector('button,canvas,summary');
    target.scrollIntoView({block:'nearest', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    control?.focus({preventScroll:true});
  });
  document.getElementById('nt-design-close').addEventListener('click', () => {
    show(false);
    try { localStorage.setItem(key,'off'); } catch {}
    if (window.parent !== window) window.parent.postMessage({type:'h0o0n:design-mode-off'},location.origin);
    else document.querySelector('#nt-town-cities button')?.focus({preventScroll:true});
  });
  window.addEventListener('message', event => {
    if (window.parent !== window && event.source === window.parent && event.origin === location.origin &&
        event.data?.type === 'h0o0n:design-mode' && typeof event.data.enabled === 'boolean') show(event.data.enabled);
  });
  window.addEventListener('storage', event => {
    if (event.key === key) show(event.newValue === 'on');
  });
  try { show(localStorage.getItem(key) === 'on'); } catch {}
})();
