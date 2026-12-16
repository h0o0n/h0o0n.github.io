(() => {
  "use strict";
  const root = document.getElementById("new-table");
  if (!root) return;
  const search = document.getElementById("nt-search");
  const status = document.getElementById("nt-status");
  const list = document.getElementById("nt-list");
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const toDate = (value) => {
    if (typeof value !== "string" || !datePattern.test(value)) return NaN;
    const time = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
  };
  const todayKST = () => toDate(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10));
  const normalize = (value) => value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, "");
  const add = (parent, tag, value) => {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  };
  let places = [];
  let updated = "";
  let unavailable = false;
  function render() {
    const query = normalize(search.value);
    const today = todayKST();
    const recent = places.filter((p) => {
      const age = (today - toDate(p.permitDate)) / 86400000;
      return age >= 0 && age < 30;
    });
    const filtered = recent.filter((p) => !query || normalize(p.name + " " + p.address).includes(query));
    const body = document.createDocumentFragment();
    for (const place of filtered) {
      const card = add(body, "li", "");
      card.className = "nt-card";
      add(card, "span", "").className = "nt-pin";
      card.firstChild.setAttribute("aria-hidden", "true");
      const details = add(card, "div", "");
      details.className = "nt-info";
      add(details, "strong", place.name).className = "nt-name";
      if (place.address) add(details, "p", place.address).className = "nt-address";
      if (place.openDate) add(details, "p", "확인된 오픈일 " + place.openDate).className = "nt-date";
      const actions = add(card, "div", "");
      actions.className = "nt-actions";
      const permit = add(actions, "time", place.permitDate);
      permit.className = "nt-date";
      permit.dateTime = place.permitDate;
      permit.title = "인허가일 " + place.permitDate;
      const link = add(actions, "a", "지도 ↗");
      link.className = "nt-map";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", place.name + " 네이버 지도에서 검색 (새 탭)");
      link.href = "https://map.naver.com/p/search/" + encodeURIComponent(place.name + " " + (place.address || "분당구"));
    }
    list.replaceChildren(body);
    const notice = unavailable ? " · 최신 데이터 미수신" : "";
    const suffix = (updated ? " · 업데이트 " + updated : "") + notice;
    status.textContent = filtered.length ? filtered.length + "곳" + suffix :
      !updated && !places.length ? "아직 인허가 데이터가 연결되지 않았어요." :
      !recent.length ? "최근 30일 내 인허가된 곳이 없어요." + suffix :
      "검색 조건에 맞는 곳이 없어요." + suffix;
  }
  status.textContent = "목록을 불러오는 중이에요.";
  fetch(root.dataset.source, { cache: "no-cache" })
    .then((response) => { if (!response.ok) throw new Error("Data unavailable"); return response.json(); })
    .then((data) => {
      if (!data || !Array.isArray(data.places)) throw new Error("Invalid data shape");
      updated = Number.isFinite(toDate(data.updatedAt)) ? data.updatedAt : "";
      unavailable = Array.isArray(data.unavailableSources) && data.unavailableSources.includes("restaurant");
      places = data.places.filter((p) => p && typeof p.name === "string" && p.name.trim() &&
        typeof p.address === "string" && p.kind === "restaurant" &&
        Number.isFinite(toDate(p.permitDate)))
        .map((p) => ({ ...p, openDate: Number.isFinite(toDate(p.openDate)) ? p.openDate : "" }))
        .sort((a, b) => b.permitDate.localeCompare(a.permitDate) || a.name.localeCompare(b.name, "ko"));
      search.addEventListener("input", render);
      render();
    })
    .catch(() => { status.textContent = "목록을 불러오지 못했어요. 잠시 후 새로고침해 주세요."; });
})();
