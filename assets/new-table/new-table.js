(() => {
  "use strict";
  const root = document.getElementById("new-table");
  if (!root) return;
  const byId = id => document.getElementById(id);
  const search = byId("nt-search"), status = byId("nt-status"), list = byId("nt-list");
  const town = window.newTableVisitTown;
  const passport = window.newTablePassport;
  const manual = byId("nt-manual-review"), manualFields = byId("nt-manual-fields");
  let manualEntry = false;
  const more = byId("nt-more"), regions = byId("nt-regions"), visitCount = byId("nt-visit-count");
  const tabs = [...root.querySelectorAll("[data-view]")];
  const categories = window.newTableCategories;
  const categoryGroup = byId("nt-category-options");
  let category = "";
  const categoryFilter = categories?.filter(categoryGroup, value => {
    category = value;
    limit = batch;
    render();
  });
  const batch = 50, day = 86400000, datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const initialView = new URLSearchParams(window.location.search).get("view");
  const launch = new URLSearchParams(window.location.search).has("launch");
  let limit = batch, view = launch || initialView === "reviews" ? "reviews" : "discover", region = "", regionSignature = "";
  let packageIntro;
  if (launch) {
    document.documentElement.classList.add("nt-game-launch");
    const toggle = byId("nt-pocket-toggle"), pocket = byId("nt-pocket");
    toggle.hidden = false;
    pocket.hidden = true;
    toggle.addEventListener("click", () => {
      pocket.hidden = !pocket.hidden;
      toggle.setAttribute("aria-expanded",String(!pocket.hidden));
    });
    packageIntro = window.newTableTitle?.launch();
  }
  for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.view === view));
  let recent = null, archive = null, archivePromise = null;
  let reviews = [], reviewState = "loading";
  let failedRecent = false, failedArchive = false;
  let reviewMode = false, editing = null, editorTrigger = null;
  const manage = byId("nt-review-mode"), editor = byId("nt-review-editor"), form = byId("nt-review-form");
  const toDate = value => {
    if (typeof value !== "string" || !datePattern.test(value)) return NaN;
    const time = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
  };
  const todayKST = () => toDate(new Date(Date.now() + 32400000).toISOString().slice(0, 10));
  const normalize = value => value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, "");
  const getRegion = address => address.match(/\(([가-힣]+동)(?=[,\s)])/u)?.[1] ||
    address.match(/분당구\s+([가-힣]+동)(?=\s|,|$)/u)?.[1] || "";
  const identity = place => JSON.stringify([normalize(place.name), normalize(place.address)]);
  const add = (parent, tag, value, className) => {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    parent.append(node);
    return node;
  };
  async function json(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, { cache: "no-cache", signal: controller.signal });
      if (!response.ok) throw new Error("Data unavailable");
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }
  async function load(url, scope) {
    const data = await json(url);
    if (!data || !Array.isArray(data.places) ||
        (scope === "all" && (data.scope !== "all" || !Number.isFinite(toDate(data.updatedAt))))) {
      throw new Error("Invalid data");
    }
    const places = data.places.filter(p => p && typeof p.name === "string" && p.name.trim() &&
      typeof p.address === "string" && p.kind === "restaurant" && Number.isFinite(toDate(p.permitDate)))
      .map(p => ({ ...p, region: getRegion(p.address), searchKey: normalize(p.name + " " + p.address),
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
  function naverPost(value) {
    if (typeof value !== "string") return "";
    try {
      const url = new URL(value);
      const id = /^[a-zA-Z0-9_-]+$/, num = /^\d+$/;
      if (url.protocol !== "https:" || url.username || url.password || url.port ||
          !["blog.naver.com","m.blog.naver.com"].includes(url.hostname)) return "";
      const classic = url.pathname.match(/^\/([a-zA-Z0-9_-]+)\/(\d+)\/?$/);
      if (classic) return "https://blog.naver.com/" + classic[1] + "/" + classic[2];
      if (url.pathname !== "/PostView.naver") return "";
      const name = url.searchParams.get("blogId"), post = url.searchParams.get("logNo");
      return name && post && id.test(name) && num.test(post) ? "https://blog.naver.com/" + name + "/" + post : "";
    } catch { return ""; }
  }
  function previewPhoto(value) {
    if (typeof value !== "string" || value.length > 320) return "";
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return "";
      if (url.hostname === "h0o0n.github.io" && /^\/(?:img|assets)\/[a-z\d_./-]+\.(?:avif|webp|png|jpe?g)$/i.test(url.pathname) && !url.pathname.includes("..")) return url.href;
      if (url.hostname === "github.com" && /^\/user-attachments\/assets\/[a-f\d-]{36}$/i.test(url.pathname)) return url.href;
    } catch {}
    return "";
  }
  const short = (value, max) => typeof value === "string" ? Array.from(value.trim()).slice(0,max).join("") : "";
  async function loadReviews() {
    const data = await json(root.dataset.reviews);
    if (!data || !Array.isArray(data.reviews)) throw new Error("Invalid reviews");
    const unique = new Map();
    for (const entry of data.reviews) {
      if (!entry || typeof entry.name !== "string" || !entry.name.trim() ||
          typeof entry.address !== "string" || !entry.address.trim() ||
          !Number.isFinite(toDate(entry.visitedOn)) || toDate(entry.visitedOn) > todayKST()) continue;
      const url = naverPost(entry.url);
      if (!url) continue;
      const name = entry.name.trim(), address = entry.address.trim();
      const place = { name, address, url, visitedOn: entry.visitedOn, region: getRegion(address),
        searchKey: normalize(name + " " + address), note: short(entry.note,90), body: short(entry.body,380), photo: previewPhoto(entry.photo) };
      const key = identity(place);
      if (!unique.has(key) || unique.get(key).visitedOn < place.visitedOn) unique.set(key, place);
    }
    return [...unique.values()].sort((a,b) => b.visitedOn.localeCompare(a.visitedOn) || a.name.localeCompare(b.name, "ko"));
  }
  function renderRegions(places) {
    const counts = new Map();
    for (const place of places) if (place.region) counts.set(place.region, (counts.get(place.region) || 0) + 1);
    const keys = [...counts.keys()].sort((a,b) => a.localeCompare(b,"ko"));
    if (region && !counts.has(region)) keys.push(region);
    const stamped = new Set(reviews.map(review => review.region).filter(Boolean));
    const signature = JSON.stringify([places.length, keys.map(key => [key, counts.get(key) || 0, stamped.has(key)])]);
    if (signature !== regionSignature) {
      regionSignature = signature;
      const focus = regions.contains(document.activeElement) ? document.activeElement.dataset.region : undefined;
      const fragment = document.createDocumentFragment();
      for (const key of ["", ...keys]) {
        const button = add(fragment,"button",key || "분당 전체");
        button.type = "button";
        button.dataset.region = key;
        const count = key ? counts.get(key) || 0 : places.length;
        if (count) add(button,"span",String(count));
        if (stamped.has(key)) {
          add(button,"span","✦","nt-zone-stamp").setAttribute("aria-hidden","true");
          button.setAttribute("aria-label",key + " " + count + "곳, 방문 후기 있음");
        }
      }
      regions.replaceChildren(fragment);
      if (focus !== undefined) [...regions.children].find(button => button.dataset.region === focus)?.focus();
    }
    for (const button of regions.children) button.setAttribute("aria-pressed", String(button.dataset.region === region));
  }
  function external(parent, label, className, url, aria) {
    const link = add(parent,"a",label,className);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label",aria + " (새 탭)");
  }
  function render() {
    const query = normalize(search.value), onReviews = view === "reviews";
    root.dataset.surface = view;
    const national = byId("nt-national"), onNational = Boolean(national && view === "nationwide");
    if(national) national.hidden = !onNational;
    search.closest("label").hidden = onNational;
    if (categoryGroup) categoryGroup.hidden = onNational || onReviews;
    if(onNational){
      window.newTableNational?.open();
      byId("nt-discovery-header").hidden = true;
      manage.hidden = true;
      byId("nt-manual-review").hidden = true;
      root.querySelector(".nt-footnote").hidden = true;
      if (town) town.root.hidden = true;
      list.hidden = true;
      more.hidden = true;
      status.hidden = true;
      return;
    }
    if (manage) manage.hidden = !onReviews && !reviewMode;
    if (query && !onReviews) loadArchive();
    const data = query ? archive || recent : recent || archive;
    const allDates = Boolean(query && archive);
    const mode = query && failedArchive ? "전체 기간 조회 불가 · 최근 30일" :
      query && !archive ? "전체 기간 불러오는 중…" : allDates ? "전체 기간" : "최근 30일";
    const today = todayKST();
    const places = onReviews ? reviews : (data?.places || []).filter(place => {
      const age = (today - toDate(place.permitDate)) / day;
      return age >= 0 && (allDates || age < 30);
    });
    byId("nt-discovery-header").hidden = onReviews && Boolean(town);
    regions.hidden = onReviews && Boolean(town);
    if (!onReviews || !town) renderRegions(places);
    if (manual) manual.hidden = !onReviews || !town;
    root.querySelector(".nt-footnote").hidden = onReviews;
    list.hidden = onReviews && Boolean(town);
    if (town) {
      town.root.hidden = !onReviews;
      if (onReviews) {
        more.hidden = true;
        town.render(reviews, query, reviewState, place => editReview(place,place,document.activeElement));
        passport?.setReviews(reviews, reviewState);
        status.textContent = "";
        status.hidden = true;
        return;
      }
    }
    status.hidden = false;
    const candidates = places.filter(place =>
      (!region || place.region === region) && (!query || place.searchKey.includes(query)));
    if (!onReviews && categoryFilter) category = categoryFilter.update(candidates.map(place => place.category), category);
    const filtered = (!onReviews && category && categories) ?
      candidates.filter(place => categories.label(place.category) === category) : candidates;
    const reviewIndex = new Map(reviews.map(review => [identity(review),review]));
    const body = document.createDocumentFragment();
    for (const place of filtered.slice(0,limit)) {
      const review = onReviews ? place : reviewIndex.get(identity(place));
      const card = add(body,"li","","nt-card");
      if (review) card.dataset.visited = "";
      add(card,"span","","nt-pin").setAttribute("aria-hidden","true");
      const details = add(card,"div","","nt-info");
      const title = add(details,"div","","nt-name-line");
      add(title,"strong",place.name,"nt-name");
      if (!onReviews) categories?.badge(title,place.category);
      if (review) add(title,"span","직접 방문","nt-stamp");
      if (place.address) add(details,"p",place.address,"nt-address");
      if (place.openDate) add(details,"p","확인된 오픈일 " + place.openDate,"nt-date");
      if (review?.note) add(details,"p",review.note,"nt-inline-note");
      const actions = add(card,"div","","nt-actions");
      const date = onReviews ? place.visitedOn : place.permitDate;
      const time = add(actions,"time",date,"nt-date");
      time.dateTime = date;
      time.title = (onReviews ? "방문일 " : "인허가일 ") + date;
      const links = add(actions,"div","","nt-card-links");
      if (review && town) {
        const read = add(links,"button","후기 읽기","nt-map nt-review-link");
        read.type = "button";
        read.addEventListener("click", () => town.open(review,read));
      } else if (review) external(links,"후기 ↗","nt-map nt-review-link",review.url,place.name + " 네이버 블로그 후기");
      external(links,"지도 ↗","nt-map","https://map.naver.com/p/search/" +
        encodeURIComponent(place.name),place.name + " 네이버 지도에서 검색");
      if (reviewMode && place.address) {
        const button = add(links,"button",review ? "후기 수정" : "후기 등록","nt-map nt-register");
        button.type = "button";
        button.addEventListener("click", () => editReview(place,review,button));
      }
    }
    list.replaceChildren(body);
    more.hidden = filtered.length <= limit;
    if (!more.hidden) more.textContent = "더 보기 (" + Math.min(limit,filtered.length) + " / " + filtered.length + ")";
    const count = filtered.length ? filtered.length + "곳" : "결과 없음";
    if (onReviews) {
      status.textContent = reviewState === "loading" ? "후기 불러오는 중…" :
        reviewState === "failed" ? "후기를 불러오지 못했어요." :
        reviews.length ? "직접 방문하고 남긴 후기 · " + count : "아직 연결된 방문 후기가 없어요.";
    } else if (!data) {
      status.textContent = failedRecent && (!query || failedArchive) ?
        "목록을 불러오지 못했어요. 잠시 후 새로고침해 주세요." : (query ? mode : "최근 30일 불러오는 중…");
    } else if (query && !archive && !failedArchive) {
      status.textContent = mode;
    } else if (!data.updatedAt && !data.places.length) {
      status.textContent = "아직 인허가 데이터가 연결되지 않았어요.";
    } else {
      status.textContent = mode + " · " + count +
        (data.updatedAt ? " · " + data.updatedAt : "") + (data.stale ? " · 최신 데이터 미수신" : "");
    }
  }
  function editReview(place, review, trigger, isManual = false) {
    if (!editor?.showModal) return;
    editing = place;
    editorTrigger = trigger;
    form.reset();
    manualEntry = isManual;
    manualFields.hidden = !isManual;
    for (const key of ["placeName","placeAddress"]) form.elements[key].required = isManual;
    byId("nt-review-message").textContent = "";
    byId("nt-review-continue").hidden = true;
    byId("nt-review-heading").textContent = review ? "방문 후기 수정" : "방문 후기 등록";
    byId("nt-review-place").textContent = isManual ? "가게 이름과 주소를 입력해 주세요." : place.name + " · " + place.address;
    const max = new Date(todayKST()).toISOString().slice(0,10);
    form.elements.visitedOn.max = max;
    if (review) for (const k of ["visitedOn","url","note","body","photo"]) {
      form.elements[k].value = review[k] || "";
    }
    editor.showModal();
  }
  manage?.addEventListener("click",()=>{
    reviewMode = !reviewMode;
    if (reviewMode && view === "reviews") {
      view = "discover";
      region = ""; limit = batch; search.value = "";
      for (const tab of tabs) tab.setAttribute("aria-pressed",String(tab.dataset.view === view));
    } else if (!reviewMode) {
      view = "reviews"; region = ""; limit = batch;
      for (const tab of tabs) tab.setAttribute("aria-pressed",String(tab.dataset.view === view));
    }
    manage.setAttribute("aria-pressed",String(reviewMode));
    manage.textContent = reviewMode ? "관리 닫기" : "후기 관리";
    render();
  });
  manual?.addEventListener("click",()=>editReview({},null,manual,true));
  byId("nt-review-close")?.addEventListener("click",()=>editor.close());
  editor?.addEventListener("close",()=>{
    editing = null;
    (editorTrigger?.isConnected ? editorTrigger : manage)?.focus({preventScroll:true});
  });
  form?.addEventListener("submit",event=>{
    event.preventDefault();
    if(!editing)return;
    const fields = new FormData(form), message = byId("nt-review-message");
    const raw = name => String(fields.get(name) || "").trim();
    const url = naverPost(raw("url")), photo = previewPhoto(raw("photo")), visitedOn = raw("visitedOn");
    if(!url) { message.textContent="네이버 블로그의 게시글 링크를 넣어 주세요."; form.elements.url.focus(); return; }
    if(!Number.isFinite(toDate(visitedOn)) || toDate(visitedOn)>todayKST()) { message.textContent="방문일을 확인해 주세요."; return; }
    if(raw("photo") && !photo) { message.textContent="사이트 이미지나 GitHub 첨부 이미지 주소를 사용해 주세요."; form.elements.photo.focus(); return; }
    const name = manualEntry ? raw("placeName") : editing.name;
    const address = manualEntry ? raw("placeAddress") : editing.address;
    if (manualEntry && (!town.cityFrom(address) || address.split(/\s+/).length < 3 || !/\d/.test(address))) {
      message.textContent = "도시와 번지가 포함된 국내 가게 주소를 입력해 주세요.";
      form.elements.placeAddress.focus();
      return;
    }
    const record={name,address,visitedOn,url,note:raw("note"),body:raw("body"),photo};
    const issue=new URL("https://github.com/h0o0n/h0o0n.github.io/issues/new");
    issue.searchParams.set("title","[신상맛집 후기 등록] " + name.slice(0,75));
    issue.searchParams.set("body","NEW_TABLE_REVIEW_V1\n" + JSON.stringify(record));
    if(issue.href.length > 7000){message.textContent="본문이 길어요. 조금 줄여 주세요.";return;}
    const fallback = byId("nt-review-continue");
    fallback.href = issue.href; fallback.hidden = false;
    message.textContent = "GitHub에서 Submit new issue를 누르면 공개 등록을 시작해요.";
    window.open(issue.href,"_blank","noopener,noreferrer");
  });
  search.addEventListener("input", () => {
    limit = batch;
    if (!normalize(search.value)) failedArchive = false;
    render();
  });
  regions.addEventListener("click", event => {
    const button = event.target.closest("button[data-region]");
    if (!button) return;
    region = button.dataset.region;
    limit = batch;
    render();
  });
  for (const tab of tabs) tab.addEventListener("click", () => {
    if (view === tab.dataset.view) return;
    view = tab.dataset.view;
    region = "";
    limit = batch;
    for (const item of tabs) item.setAttribute("aria-pressed",String(item === tab));
    render();
  });
  more.addEventListener("click", () => {
    const firstNew = limit;
    limit += batch;
    render();
    list.children[firstNew]?.querySelector("a")?.focus({preventScroll:true});
  });
  load(root.dataset.source,"recent").then(value => { recent = value; }).catch(() => { failedRecent = true; }).finally(render);
  loadReviews().then(value => {
    reviews = value;
    visitCount.textContent = String(value.length);
    reviewState = "ready";
  }).catch(() => {
    visitCount.textContent = "–";
    reviewState = "failed";
  }).finally(() => {
    render();
    packageIntro?.ready(reviewState);
  });
  render();
})();
