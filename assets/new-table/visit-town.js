(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const root = byId("nt-town");
  if (!root) return;
  const cities = byId("nt-town-cities"), street = byId("nt-town-street"), empty = byId("nt-town-empty");
  const dialog = byId("nt-town-dialog"), panel = byId("nt-town-review"), more = byId("nt-town-more");
  const village = window.newTableVillage, directory = byId("nt-town-directory");
  if (!village?.available) directory.open = true;
  const svgNS = "http://www.w3.org/2000/svg";
  const colors = [["#53364f","#e37a71","#f6b18d"],["#2c5259","#70bba5","#e0cb7e"],["#383c63","#9291e4","#f5baa9"],["#573c2c","#e5a973","#f5d18c"]];
  const metros = [
    ["서울","서울특별시"],["부산","부산광역시"],["대구","대구광역시"],["인천","인천광역시"],
    ["광주","광주광역시"],["대전","대전광역시"],["울산","울산광역시"],["세종","세종특별자치시"]
  ];
  // These fictional storefronts preview the interface only while the public journal is empty.
  const samples = [
    ["성남시","별빛 카츠집","바삭한 첫 한입","얇은 튀김옷에 부드러운 등심. 소금만 살짝 찍어 먹는 장면을 가정한 샘플이에요."],
    ["서울특별시","달무리 국수점","따끈하고 맑은 국물","비 오는 날 들른 작은 국숫집을 상상해서 쓴 샘플이에요."],
    ["부산광역시","파도 앞 식당","노을이 어울리는 한 끼","창가로 바다가 보이는 가상의 식당이에요."]
  ].map(([address,name,note,body]) => ({
    address,name,note,body,searchKey:(name+address).replace(/\s+/g,""),sample:true
  }));
  let city = "", openedBy = null, limit = 18, displayed = [], signature = "";
  function cityFrom(address) {
    const parts = address.normalize("NFC").trim().split(/\s+/);
    const first = parts[0];
    const metro = metros.find(pair => pair.includes(first) || (first === "서울시" && pair[0] === "서울"));
    if (metro) return metro[0];
    const local = /도$/u.test(first) ? parts[1] : first;
    return local && /^[가-힣]{2,}(?:시|군)$/u.test(local) ? local : "";
  }
  function add(parent, tag, string, classes) {
    const node = document.createElement(tag);
    if (classes) node.className = classes;
    node.textContent = string;
    parent.append(node);
    return node;
  }
  function button(parent, value, classes) {
    const node = add(parent,"button",value,classes);
    node.type = "button";
    return node;
  }
  function initializeStorePreviews() {
    const map = byId("nt-village");
    const screen = byId("nt-village-screen");
    if (!map || !screen) return null;
    const tray = document.createElement("div");
    tray.className = "nt-preview-tray";
    tray.setAttribute("role", "group");
    tray.setAttribute("aria-label", "가게 후기 미리보기");
    tray.hidden = true;
    const preview = document.createElement("aside");
    preview.id = "nt-village-preview";
    preview.className = "nt-store-preview";
    preview.setAttribute("aria-label", "후기 미리보기");
    preview.hidden = true;
    screen.before(tray);
    screen.append(preview);
    let options = new Map(), current = null, pinned = false;
    const hasPreview = place => place && !place.sample && (place.note || place.body || place.photo);
    const optionFor = target => options.get(target?.closest?.("[data-village-shop]"));
    function clear() {
      if (current) {
        current.chip.setAttribute("aria-expanded", "false");
        current.node.removeAttribute("data-review-peek");
      }
      current = null;
      pinned = false;
      preview.hidden = true;
      preview.replaceChildren();
    }
    function show(option, hold = false) {
      if (!option || dialog.open) return;
      if (option === current) {
        pinned = pinned || hold;
        option.chip.setAttribute("aria-expanded", "true");
        return;
      }
      clear();
      current = option;
      pinned = hold;
      option.chip.setAttribute("aria-expanded", "true");
      option.node.dataset.reviewPeek = "true";
      const place = option.place;
      const copy = add(preview, "div", "", "nt-store-preview-copy");
      add(copy, "p", "방문 후기 미리보기", "nt-store-preview-label");
      add(copy, "strong", place.name, "nt-store-preview-name");
      if (place.note) add(copy, "p", place.note, "nt-store-preview-note");
      if (place.body && place.body !== place.note) {
        const chars = Array.from(place.body.trim());
        add(copy, "p", chars.slice(0, 120).join("") + (chars.length > 120 ? "…" : ""), "nt-store-preview-excerpt");
      }
      if (place.photo) {
        const photo = add(preview, "img", "", "nt-store-preview-photo");
        photo.alt = place.name + " 방문 사진";
        photo.loading = "lazy";
        photo.decoding = "async";
        photo.referrerPolicy = "no-referrer";
        photo.addEventListener("error", () => {
          if (current !== option) return;
          photo.remove();
          if (!place.note && !place.body) {
            add(copy, "p", "사진을 불러오지 못했어요.", "nt-store-preview-excerpt");
          }
        }, {once:true});
        photo.src = place.photo;
      }
      if (place.url) {
        try {
          const source = new URL(place.url);
          if (source.protocol === "https:" && !source.port && !source.username && !source.password &&
              ["blog.naver.com", "m.blog.naver.com"].includes(source.hostname)) {
            const link = add(copy, "a", "네이버 원문 ↗", "nt-store-preview-source");
            link.href = source.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.setAttribute("aria-label", place.name + " 네이버 후기 원문 (새 탭)");
          }
        } catch {}
      }
      preview.hidden = false;
    }
    map.addEventListener("nt-village-preview-shops", event => {
      if (!Array.isArray(event.detail)) return;
      clear();
      options = new Map();
      tray.replaceChildren();
      for (const {node, place} of event.detail) {
        if (!node || !map.contains(node) || !hasPreview(place)) continue;
        if (!options.size) add(tray, "span", "미리보기", "nt-preview-tray-label");
        const chip = button(tray, place.name, "nt-preview-chip");
        chip.setAttribute("aria-controls", preview.id);
        chip.setAttribute("aria-expanded", "false");
        chip.setAttribute("aria-label", place.name + " 후기 미리보기");
        const option = {node, place, chip};
        options.set(node, option);
        chip.addEventListener("click", () => {
          if (current === option && pinned) clear();
          else show(option, true);
        });
      }
      tray.hidden = !options.size;
    });
    map.addEventListener("pointerover", event => {
      if (event.pointerType !== "mouse" || pinned) return;
      const option = optionFor(event.target);
      if (option) show(option);
      else if (event.target?.closest?.("[data-village-shop]")) clear();
    });
    map.addEventListener("pointerleave", () => {
      if (!pinned && !map.contains(document.activeElement)) clear();
    });
    map.addEventListener("focusin", event => {
      const option = optionFor(event.target);
      if (!pinned && option && option.node.matches(":focus-visible")) show(option);
    });
    map.addEventListener("focusout", event => {
      if (!pinned && !map.contains(event.relatedTarget)) clear();
    });
    map.addEventListener("keydown", event => {
      if (event.key === "Escape" && current) {
        clear();
        event.preventDefault();
        event.stopPropagation();
      }
    });
    return {clear};
  }
  const storePreviews = initializeStorePreviews();
  function art(parent, index, asleep = false) {
    const [base, roof, trim] = colors[index % colors.length];
    const scene = document.createElementNS(svgNS,"svg");
    const rect = (x,y,w,h,fill) => {
      const node = document.createElementNS(svgNS,"rect");
      for (const [key,value] of Object.entries({x,y,width:w,height:h,fill})) node.setAttribute(key,value);
      scene.append(node);
    };
    scene.setAttribute("viewBox","0 0 112 74");
    scene.setAttribute("shape-rendering","crispEdges");
    scene.setAttribute("aria-hidden","true");
    scene.setAttribute("focusable","false");
    rect(11,65,91,4,"#1c2033"); rect(16,66,80,2,"#4d4560");
    rect(17,27,78,37,"#161826"); rect(20,29,72,33,base);
    rect(23,16,66,8,roof); rect(18,23,76,5,roof); rect(14,28,84,5,"#181a29");
    rect(19,29,74,3,trim); rect(27,36,35,17,"#1f2131"); rect(30,39,29,11,asleep?"#41435a":"#ffd778");
    if(!asleep){ rect(30,39,29,3,"#ffefb4"); rect(39,39,2,11,"#c17851"); rect(49,39,2,11,"#c17851"); }
    rect(67,35,17,28,"#222437"); rect(70,39,11,24,"#594056"); rect(72,40,7,9,asleep?"#444258":"#ffd778"); rect(78,54,2,2,"#ffe5a0");
    rect(25,54,38,3,trim); rect(31,9,29,10,"#1a1b2c"); rect(34,11,23,5,asleep?"#625571":"#ffca7a");
    rect(36,12,5,2,"#68607c"); rect(44,12,4,2,"#68607c"); rect(51,12,4,2,"#68607c");
    rect(8,57,5,7,"#5b3a50"); rect(7,53,7,4,"#67a78f"); rect(98,57,6,8,"#5b3a50"); rect(97,52,8,5,"#67a78f");
    if(!asleep){rect(101,16,2,8,"#ffdf9b");rect(98,19,8,2,"#ffdf9b");rect(9,14,2,2,"#a99bd3");}
    parent.append(scene);
  }
  [1,0,2].forEach(i => art(byId("nt-town-scenery"),i,true));
  const areaFor = place => cityFrom(place.address) || "기타 지역";
  function render(reviews, query, status, edit) {
    const demo = status === "ready" && reviews.length === 0;
    const entries = demo ? samples : reviews;
    const areas = new Map();
    for (const place of entries) {
      const area = areaFor(place);
      areas.set(area,(areas.get(area) || 0) + 1);
    }
    if (city && !areas.has(city)) city = "";
    const nextSignature = JSON.stringify([status,demo,[...areas],entries.map(p => [p.name,p.address,p.visitedOn]),query,city]);
    if (nextSignature !== signature) { limit = 18; signature = nextSignature; }
    const focusKey = cities.contains(document.activeElement) ? document.activeElement.dataset.city : undefined;
    const names = [...areas.keys()].sort((a,b) => a.localeCompare(b,"ko"));
    const all = [["","전체 도시",entries.length], ...names.map(name => [name,name,areas.get(name)])];
    cities.replaceChildren();
    for (const [value,label,count] of all) {
      const node = button(cities,label,"nt-town-city");
      node.dataset.city = value;
      if (count) {
        add(node,"span",String(count)).setAttribute("aria-hidden","true");
        node.setAttribute("aria-label",label + ", " + count + "곳");
      }
      node.setAttribute("aria-pressed",String(city === value));
      node.onclick = () => { city = value; render(reviews,query,status,edit); };
    }
    if (focusKey !== undefined) [...cities.children].find(b=>b.dataset.city===focusKey)?.focus({preventScroll:true});
    byId("nt-town-title").textContent = city ? city + " 맛집 골목" : "맛집 골목";
    byId("nt-town-score").textContent = demo
      ? "샘플 · " + names.length + " 도시"
      : names.length + " 도시 · " + reviews.length + " 방문";
    displayed = entries.filter(p => (!city || areaFor(p) === city) && (!query || p.searchKey.includes(query)));
    street.replaceChildren();
    displayed.slice(0,limit).forEach(place => {
      const cell = add(street,"li","","nt-town-lot");
      const door = button(cell,"","nt-town-door");
      door.setAttribute("aria-haspopup","dialog");
      const picture = add(door,"div","","nt-town-store");
      art(picture,Array.from(place.name).reduce((sum,c)=>sum+c.codePointAt(0),0));
      const label = add(door,"span","","nt-town-sign");
      add(label,"span",areaFor(place) + (place.sample ? " · 샘플" : ""),"nt-town-area");
      add(label,"strong",place.name);
      door.onclick = () => open(place,door,edit);
    });
    if (village?.available) village.render(displayed, city || "전체 도시", (place, trigger) => open(place,trigger,edit), {force: status === "ready" && !query});
    directory.hidden = !displayed.length;
    empty.hidden = displayed.length > 0 || Boolean(village?.available && status === "ready" && !query);
    street.hidden = !displayed.length;
    const note = status === "loading" ? "방문 기록을 불러오는 중…" :
      status === "failed" ? "방문 기록을 불러오지 못했어요." :
      entries.length ? "이 골목엔 검색 결과가 없어요." : "아직 불이 켜진 가게가 없어요.";
    byId("nt-town-empty-label").textContent = note;
    more.hidden = displayed.length <= limit;
    more.onclick = () => {
      const firstNew = limit;
      limit += 18;
      render(reviews,query,status,edit);
      street.children[firstNew]?.querySelector("button")?.focus();
    };
  }
  function open(place, trigger, edit) {
    if (!dialog.showModal) return;
    storePreviews?.clear();
    openedBy = trigger;
    panel.replaceChildren();
    const interior = window.newTableInterior;
    dialog.classList.toggle("nt-room-dialog",Boolean(interior));
    const cover = add(panel,"div","","nt-town-cover");
    const close = button(cover,"×","nt-town-close");
    close.setAttribute("aria-label","후기 닫기");
    close.onclick = () => dialog.close();
    close.title = "골목으로 나가기";
    if (interior) {
      add(cover,"span","⌂  " + areaFor(place) + " / 가게 안","nt-room-label");
      interior.mount(cover,place);
    } else art(cover,2);
    const body = add(panel,"div","","nt-town-talk");
    const intro = add(body,"div","","nt-room-intro");
    if (interior) interior.portrait(intro,place);
    const identity = add(intro,"div","","nt-room-identity");
    add(identity,"p",place.sample ? "샘플 후기" : "방문 수첩","nt-town-kicker");
    const heading = add(identity,"h2",place.name);
    heading.id = "nt-town-review-title";
    if (place.sample) add(body,"p","실제 방문 기록이 아닌 가상의 가게예요.","nt-town-address");
    else {
      add(body,"time",place.visitedOn).dateTime = place.visitedOn;
      add(body,"p",place.address,"nt-town-address");
    }
    if (place.note) add(body,"p",place.note,"nt-town-line");
    if (place.body) add(body,"p",place.body,"nt-town-story");
    if (place.photo) {
      const album = add(body,"details","","nt-room-album");
      add(album,"summary","방문 사진 보기");
      const photo=add(album,"img","","nt-room-photo");
      photo.alt=place.name+" 방문 사진";
      photo.src=place.photo;
      photo.loading="lazy";
      photo.referrerPolicy="no-referrer";
      photo.onerror=()=>{photo.remove();album.hidden=true;};
    }
    if (!place.sample) {
      const actions = add(body,"div","","nt-town-actions");
      const link = add(actions,"a","네이버 원문 보기 ↗","nt-town-link");
      link.href = place.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      if (edit && byId("nt-review-mode").getAttribute("aria-pressed") === "true") {
        button(actions,"후기 수정","nt-town-edit").onclick = () => { dialog.close(); openedBy = null; edit(place); };
      }
    }
    dialog.showModal();
    close.focus();
  }
  dialog.addEventListener("click",event => {
    if(event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if(event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener("close",() => { openedBy?.focus({preventScroll:true}); openedBy = null; });
  window.newTableVisitTown = { cityFrom, root, render, open };
})();