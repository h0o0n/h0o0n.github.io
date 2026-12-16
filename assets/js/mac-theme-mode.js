(() => {
  "use strict";
  const doc = document.documentElement, key = "h0o0n.desktop.appearance.v1";
  if (!doc.hasAttribute("data-desk-theme") && !(window.self !== window.top && window.name === "h0o0n-desktop-content")) return;
  function paint(mode) {
    doc.dataset.deskMode = mode === "night" ? "night" : "day";
    window.dispatchEvent(new Event("desktop-appearance"));
  }
  let stored;
  try { stored = localStorage.getItem(key); } catch {}
  paint(stored);
  window.addEventListener("storage", event => { if (event.key === key || event.key === null) paint(event.newValue); });
  window.DesktopAppearance = {
    toggle() {
      const next = doc.dataset.deskMode === "night" ? "day" : "night";
      try { localStorage.setItem(key,next); } catch {
        // Keep the current desktop usable even if this browser disables persistence.
        for (const frame of document.querySelectorAll('iframe[name="h0o0n-desktop-content"]')) {
          try { frame.contentDocument.documentElement.dataset.deskMode = next; } catch {}
        }
      }
      paint(next);
    }
  };
})();
