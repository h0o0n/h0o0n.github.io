(() => {
  "use strict";
  const id = value => document.getElementById(value);
  const dialog = id("nt-passport"), town = window.newTableVisitTown;
  if (!dialog?.showModal || !town?.open) return;
  const launch = id("nt-passport-open"), close = id("nt-passport-close");
  const count = id("nt-passport-count"), pages = id("nt-passport-cities");
  const ink = ["plum", "ocean", "pine", "clay"];
  const cityInk = {"서울":"plum", "부산":"ocean", "제주시":"pine", "서귀포시":"pine", "성남시":"clay"};
  const motifs = {
    "서울":"M4 20h16m-13 0v-6h3v-4h4v10m2 0v-8h3v8M12 10V4",
    "부산":"M3 10c3 0 3-3 6-3s3 3 6 3 3-3 6-3M3 15c3 0 3-3 6-3s3 3 6 3 3-3 6-3",
    "제주시":"M3 18h18L15 8l-3 4-2-2-7 8m6-11 1-2h0",
    "서귀포시":"M3 18h18L15 8l-3 4-2-2-7 8m6-11 1-2h0",
    "성남시":"M3 19h18M8 19v-4M16 19v-4M4 15l4-8 4 8H4Zm8 0 4-10 4 10h-8Z"
  };
  let data = [], source = null, status = "loading";
  function add(parent, tag, value = "", className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value;
    parent.append(node);
    return node;
  }
  function art(parent, city) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox","0 0 24 24");
    svg.setAttribute("aria-hidden","true");
    path.setAttribute("d", motifs[city] || "M4 20h16M6 18v-7h12v7M4 11l2-5h12l2 5H4Zm6 7v-4h4v4");
    path.setAttribute("fill","none");
    path.setAttribute("stroke","currentColor");
    path.setAttribute("stroke-width","1.6");
    path.setAttribute("stroke-linecap","round");
    path.setAttribute("stroke-linejoin","round");
    svg.append(path);
    parent.append(svg);
  }
  function draw() {
    pages.replaceChildren();
    const cities = new Map();
    for (const place of data) {
      const city = town.cityFrom(place.address) || "기타 지역";
      if (!cities.has(city)) cities.set(city, []);
      cities.get(city).push(place);
    }
    count.textContent = cities.size ? cities.size + "개 도시 · " + data.length + "개 도장" : "";
    if (!cities.size) {
      const empty = add(pages,"div","","nt-passport-empty");
      add(empty,"span","✧").setAttribute("aria-hidden","true");
      add(empty,"strong",status === "loading" ? "여권을 펼치는 중…" :
        status === "failed" ? "방문 기록을 불러오지 못했어요." : "첫 도장 자리가 비어 있어요.");
      if (status === "ready") add(empty,"p","방문 후기를 등록하면 여기에 도시별 도장이 찍혀요.");
      return;
    }
    for (const [city, places] of cities) {
      const section = add(pages,"section","","nt-passport-city");
      const head = add(section,"header","","nt-passport-city-head");
      add(head,"h3",city);
      add(head,"span",places.length + "곳");
      const list = add(section,"ul","","nt-passport-stamps");
      let visible = 0;
      const more = add(section,"button","도장 더 보기","nt-passport-more");
      more.type = "button";
      function appendStamps(focus) {
        const first = visible;
        for (const place of places.slice(first,first+12)) {
          const stamp = add(add(list,"li"),"button","","nt-passport-stamp");
          stamp.type = "button";
          stamp.dataset.ink = cityInk[city] || ink[[...city].reduce((n,c) => n+c.codePointAt(0),0)%ink.length];
          stamp.setAttribute("aria-label", place.name + " · " + place.visitedOn + " 방문 후기");
          const seal = add(stamp,"span","","nt-passport-seal");
          seal.setAttribute("aria-hidden","true");
          art(seal,city);
          add(seal,"span",city);
          add(stamp,"strong",place.name);
          add(stamp,"time",place.visitedOn).dateTime = place.visitedOn;
          stamp.addEventListener("click",() => {
            town.open(place,stamp);
            const photo = document.querySelector("#nt-town-review .nt-room-album");
            if (photo) photo.open = true;
          });
          visible++;
        }
        more.hidden = visible >= places.length;
        if (focus) list.children[first]?.querySelector("button")?.focus();
      }
      more.addEventListener("click",() => appendStamps(true));
      appendStamps(false);
    }
  }
  launch.hidden = false;
  launch.addEventListener("click",() => {
    if (!dialog.open) {
      draw();
      dialog.showModal();
      close.focus();
    }
  });
  close.addEventListener("click",() => dialog.close());
  dialog.addEventListener("close",() => launch.focus({preventScroll:true}));
  window.newTablePassport = {
    setReviews(reviews, nextStatus) {
      const changed = status !== nextStatus || source !== reviews;
      if (!changed) return;
      data = reviews.filter(place => !place.sample);
      source = reviews;
      status = nextStatus;
      if (dialog.open) draw();
    }
  };
})();
