(() => {
  "use strict";
  const unknown = "미분류", collator = new Intl.Collator("ko");
  function label(value) {
    if (typeof value !== "string") return unknown;
    const text = value.normalize("NFC").trim().replace(/\s+/gu, " ");
    return /^(?=.{1,28}$)(?=.*[a-z가-힣])[a-z0-9가-힣 (),./&·-]+$/iu.test(text) ? text : unknown;
  }
  function badge(parent, value) {
    const text = label(value);
    const el = document.createElement("span");
    el.className = "nt-category-badge";
    el.dataset.categoryTone = text === unknown ? "unknown" :
      /커피|카페|다방|제과/.test(text) ? "tea" :
      /호프|주점|통닭|치킨/.test(text) ? "warm" :
      /횟집|일식|중국식|중식/.test(text) ? "cool" : "food";
    el.textContent = text;
    el.title = text === unknown ? "공공데이터에 등록된 업태가 없어요." : "공공데이터 인허가 업태";
    parent.append(el);
  }
  function filter(container, onChange) {
    if (!container) return null;
    let signature = "";
    function update(values, selected = "") {
      const counts = new Map();
      for (const value of values) {
        const text = label(value);
        counts.set(text, (counts.get(text) || 0) + 1);
      }
      if (!counts.has(selected)) selected = "";
      container.hidden = !counts.size || (counts.size === 1 && counts.has(unknown));
      const ordered = [...counts].sort((a,b) =>
        Number(a[0] === unknown) - Number(b[0] === unknown) ||
        b[1] - a[1] || collator.compare(a[0], b[0]));
      const next = JSON.stringify([selected, ordered]);
      if (next === signature) return selected;
      signature = next;
      const active = container.contains(document.activeElement) ? document.activeElement.dataset.category : undefined;
      const choices = document.createDocumentFragment();
      const title = document.createElement("span");
      title.className = "nt-category-heading";
      title.textContent = "업태";
      choices.append(title);
      for (const [key, count] of [["", values.length], ...ordered]) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.category = key;
        button.setAttribute("aria-pressed", String(key === selected));
        button.append(key || "전체");
        const number = document.createElement("span");
        number.textContent = count.toLocaleString("ko-KR");
        button.append(number);
        choices.append(button);
      }
      container.replaceChildren(choices);
      if (active !== undefined && !container.hidden)
        [...container.querySelectorAll("button")].find(button => button.dataset.category === active)?.focus({ preventScroll: true });
      return selected;
    }
    container.addEventListener("click", event => {
      const button = event.target.closest("button[data-category]");
      if (button && !container.hidden) onChange(button.dataset.category);
    });
    return {update};
  }
  window.newTableCategories = {label, badge, filter};
})();
