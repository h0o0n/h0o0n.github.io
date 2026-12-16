(() => {
  "use strict";
  const root = document.getElementById("new-table");
  if (!root) return;
  const search = document.getElementById("nt-search");
  const status = document.getElementById("nt-status");
  const list = document.getElementById("nt-list");
  const more = document.getElementById("nt-more");
  const batch = 50;
  let limit = batch;
  let recent = null, archive = null, archivePromise = null;
  let failedRecent = false, failedArchive = false;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const toDate = value => {
    if (typeof value !== "string" || !datePattern.test(value)) return NaN;
    const time = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value ? time : NaN;
  };
  const todayKST = () => toDate(new Date(Date.now() + 32400000).toISOString().slice(0,10));
  const normalize = value => value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, "");
  const add = (parent, tag, value) => {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  };

  async function load(url, scope) {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error("Data unavailable");
    const data = await response.json();
    if (!data || !Array.isArray(data.places) ||
        (scope === "all" && (data.scope !== "all" || !Number.isFinite(toDate(data.updatedAt))))) {
      throw new Error("Invalid data");
    }
    const places = data.places.filter(p => p && typeof p.name === "string" && p.name.trim() &&
      typeof p.address === "string" && p.kind === "restaurant" && Number.isFinite(toDate(p.permitDate)))
      .map(p => ({ ...p, searchKey: normalize(p.name + " " + p.address),
        openDate: Number.isFinite(toDate(p.openDate)) ? p.openDate : "" }))
      .sort((a,b) => b.permitDate.localeCompare(a.permitDate) || a.name.localeCompare(b.name,"ko"));
    return {
      places,
      updatedAt: Number.isFinite(toDate(data.updatedAt)) ? data.updatedAt : "",
      stale: Array.isArray(data.unavailableSources) && data.unavailableSources.includes("restaurant")
    };
  }
  function loadArchive() {
    if (archive || archivePromise || failedArchive) return;
    archivePromise = load(root.dataset.archive,"all")
      .then(value => { archive = value; })
      .catch(() => { failedArchive = true; })
      .finally(() => { archivePromise = null; render(); });
  }
  function render() {
    const query = normalize(search.value);
    if (query) loadArchive();
    const data = (query ? archive || recent : recent || archive);
    const scope = query && archive ? "전체 기간" : "최근 30일";
    const mode = query && failedArchive ? "전체 기간 조회 실패 · 최근 30일" :
      query && !archive ? "전체 기간 불러오는 중" : scope;
    if (!data) {
      list.replaceChildren();
      more.hidden = true;
      status.textContent = failedRecent && (!query || failedArchive) ? "목록을 불러오지 못했어요. 잠시 후 새로고침해 주세요." : mode + "…";
      return;
    }
    const today = todayKST();
    const filtered = data.places.filter(p => {
      const age = (today - toDate(p.permitDate)) / 86400000;
      return age >= 0 && (scope === "전체 기간" || age < 30) && (!query || p.searchKey.includes(query));
    });
    const body = document.createDocumentFragment();
    for (const place of filtered.slice(0,limit)) {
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
    more.hidden = filtered.length <= limit;
    if (!more.hidden) more.textContent = "더 보기 (" + Math.min(limit,filtered.length) + " / " + filtered.length + ")";
    const suffix = data.updatedAt ? " · " + data.updatedAt : "";
    const stale = data.stale ? " · 최신 데이터 미수신" : "";
    if (query && !archive && !failedArchive) {
      status.textContent = "전체 기간 불러오는 중…";
    } else if (!data.updatedAt && !data.places.length) {
      status.textContent = "아직 인허가 데이터가 연결되지 않았어요.";
    } else {
      status.textContent = mode + " · " + (filtered.length ? filtered.length + "곳" : "결과 없음") + suffix + stale;
    }
  }
  search.addEventListener("input", () => {
    limit = batch;
    if (!normalize(search.value)) failedArchive = false;
    render();
  });
  more.addEventListener("click", () => {
    const firstNew = limit;
    limit += batch;
    render();
    list.children[firstNew]?.querySelector("a")?.focus({preventScroll:true});
  });
  load(root.dataset.source,"recent").then(value => { recent = value; }).catch(() => { failedRecent = true; }).finally(render);
  render();
})();
