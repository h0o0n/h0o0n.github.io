(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const root = get("nt-village"), canvas = get("nt-village-canvas");
  const ctx = canvas?.getContext("2d");
  if (!root || !ctx) return;
  const W=24,H=14,T=16, MAX=4, motion=window.matchMedia("(prefers-reduced-motion: reduce)");
  const doors=get("nt-village-doors"), enter=get("nt-village-enter"), pageBox=get("nt-village-pages");
  const prev=get("nt-village-prev"), next=get("nt-village-next"), block=get("nt-village-block");
  const back=document.createElement("canvas"); back.width=W*T; back.height=H*T;
  const bg=back.getContext("2d");
  if (!bg) return;
  const direction=[[0,-1],[-1,0],[0,1],[1,0]];
  const roofs=[["#66413c","#9e4f43","#d97c58","#f3a36f"],["#334b4e","#45807b","#68ab8b","#a9c692"],["#4b3c63","#776498","#ab8baa","#d5aac0"],["#625042","#a57645","#dba763","#f2c787"]];
  const positions={1:[12],2:[7,17],3:[5,12,19],4:[4,9,14,19]};
  const keys={ArrowUp:0,w:0,ArrowLeft:1,a:1,ArrowDown:2,s:2,ArrowRight:3,d:3};
  const keyNames={up:0,left:1,down:2,right:3};
  let entries=[], city="", token="", page=0, shops=[], onOpen, frame=0, walking=null, route=[], arrived=null;
  let x=11,y=11,px=x*T+8,py=y*T+8,facing=2,tick=0, breeze=0, visible=false;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;}).observe(canvas);
    setInterval(()=>{
      if (!visible || !token || document.hidden || motion.matches) return;
      breeze=(breeze+1)%72;
      if(!frame) paint();
    },165);
  }
  const fill=(g,color,a,b,w,h)=>{g.fillStyle=color;g.fillRect(a,b,w,h);};
  const noise=(a,b)=>((a*53+b*71+a*b*17)>>>0)%97;
  const lake=(a,b)=>a>=17 && a<=22 && b>=10 && b<=12 && !((a===17||a===22)&&b===12);
  const treeTiles=[[1,2],[2,1],[3,0],[7,1],[9,0],[11,1],[13,0],[15,1],[19,0],[22,1],[23,2],[1,5],[22,5],[1,11],[2,12],[4,12],[7,11],[16,12],[22,9],[23,11]];
  const cartTiles=[[3,10],[4,10],[15,11]];
  const isPath=(a,b)=> (b===8 && a>0 && a<23) || (a>=10 && a<=11 && b>=8) ||
    (b===9 && a>=3 && a<=19) || shops.some(s=>s.x===a && b===7);
  const walkable=(a,b)=>a>=1&&a<=22&&b>=2&&b<=12&&!lake(a,b)
    && !treeTiles.some(([ta,tb])=>ta===a&&tb===b)
    && !cartTiles.some(([ta,tb])=>ta===a&&tb===b)
    && !shops.some(s=>Math.abs(s.x-a)<=1 && b>=3 && b<=6);
  function tree(a,b,s=0) {
    const X=a*T+8,Y=b*T+13;
    const pink=city==="서울" && s%3===0;
    const sh=pink?"#6a5c64":"#3d6544", ink=pink?"#a16e81":"#497d4f", leaf=pink?"#cf8e9c":"#659258", tip=pink?"#e6afb0":"#8bb26b";
    fill(bg,"#829857",X-11,Y-2,23,4); fill(bg,"#775345",X-2,Y-9,5,9);
    fill(bg,sh,X-11,Y-17,23,12); fill(bg,sh,X-8,Y-24,17,20);
    fill(bg,ink,X-14,Y-16,27,7); fill(bg,ink,X-11,Y-21,22,11);
    fill(bg,leaf,X-10,Y-19,17,7); fill(bg,leaf,X-6,Y-24,12,11);
    fill(bg,tip,X-5,Y-22,8,3); fill(bg,tip,X-10,Y-16,5,2);
    for(let k=0;k<3;k++) fill(bg,s%4===0?"#ebaf77":leaf,X-8+k*7,Y-10-(k%2)*4,2,2);
  }
  function shop(s,index) {
    const X=s.x*T+8,Y=37, [edge,shade,roof,gold]=roofs[(index+(city==="부산"?1:0))%roofs.length];
    fill(bg,"#8b9c60",X-31,Y+63,66,5);
    fill(bg,"#634b3d",X-25,Y+23,50,41);
    fill(bg,"#ead6a0",X-22,Y+26,44,34);
    fill(bg,"#c6a47a",X-22,Y+29,44,4);
    fill(bg,"#aa8261",X-22,Y+57,44,5);
    for(let y=34;y<59;y+=6) fill(bg,"#dfbf89",X-21,Y+y,42,1);
    fill(bg,edge,X-31,Y+16,62,12); fill(bg,shade,X-28,Y+9,56,14);
    fill(bg,shade,X-24,Y+3,48,19); fill(bg,roof,X-21,Y,42,14);
    fill(bg,gold,X-19,Y+1,38,2);
    for(let k=0;k<4;k++) {
      fill(bg,k%2?gold:roof,X-24-k*2,Y+5+k*5,48+k*4,2);
      for(let i=0;i<7;i++) fill(bg,shade,X-23+i*7+(k%2)*3,Y+7+k*5,1,3);
    }
    fill(bg,edge,X-12,Y+25,24,8);fill(bg,gold,X-10,Y+26,20,5);
    for(let k=0;k<5;k++) fill(bg,edge,X-9+4*k,Y+28,2,1);
    for(const m of [-19,10]) {
      fill(bg,"#754e43",X+m,Y+38,10,12);fill(bg,"#ffe4a7",X+m+2,Y+40,6,7);fill(bg,gold,X+m+4,Y+40,1,7);
      fill(bg,roof,X+m-1,Y+49,12,2);
    }
    fill(bg,"#714d41",X-6,Y+40,13,23);fill(bg,"#9d6b4a",X-4,Y+42,9,18);
    fill(bg,"#ffd998",X-3,Y+44,7,7);fill(bg,gold,X+2,Y+54,2,2);
    fill(bg,"#b59368",X-9,Y+62,19,3);
    fill(bg,shade,X-26,Y+58,5,5); fill(bg,"#7b9860",X-28,Y+55,7,3);
    fill(bg,shade,X+21,Y+58,5,5); fill(bg,"#86a45c",X+21,Y+54,7,4);
  }
  function scenery() {
    fill(bg,city==="부산"?"#9eb575":"#a6b778",0,0,384,224);
    for(let b=0;b<H;b++) for(let a=0;a<W;a++) {
      const z=noise(a,b), X=a*T, Y=b*T;
      if (lake(a,b)) {
        fill(bg,"#86ae9b",X,Y,16,16);
        fill(bg,(a+b)%3?"#589f9c":"#63aaa1",X+(a===17?2:0),Y+(b===10?3:0),a===17||a===22?14:16,b===12?12:16);
        if(z%2) fill(bg,"#90c5af",X+3,Y+5+(z%6),7,1);
        if(z%7===0){fill(bg,"#6f9d65",X+3,Y+8,7,4);fill(bg,"#ebe0b0",X+6,Y+7,2,2);}
      } else if(isPath(a,b)) {
        fill(bg,"#c19f72",X,Y,16,16); fill(bg,(z%3===0?"#dbc395":"#d5bb89"),X,Y+1,16,14);
        fill(bg,"#bf9f73",X+(z%9),Y+3+(z%9),3,1);
        if(z%5===0)fill(bg,"#ebd5a7",X+4,Y+8,5,1);
      } else {
        fill(bg,z%3===0?"#adbc80":"#9fb575",X,Y,16,16);
        if(z%3){fill(bg,"#8ca568",X+(z%9),Y+6+z%7,3,1);fill(bg,"#89a264",X+5,Y+5+z%7,1,3);}
        if(z%7===0&&b>1) {
          fill(bg,"#728c53",X+9,Y+9,1,4);fill(bg,["#efd5a2","#f1d591","#df9884"][z%3],X+8,Y+8,3,2);
        }
      }
    }
    fill(bg,"#9a774c",16,27,353,3);fill(bg,"#c5a46a",16,23,353,3);
    for(let i=18;i<369;i+=17){fill(bg,"#8c6a49",i,21,3,13);fill(bg,"#e0bb7b",i,20,3,2);}
    treeTiles.forEach(([a,b],i)=>tree(a,b,i));
    shops.forEach(shop);
    fill(bg,"#a28558",51,174,26,8);fill(bg,"#795e49",52,168,22,9);fill(bg,"#d4ad70",50,164,26,6);
    fill(bg,"#9c5844",49,160,28,5);fill(bg,"#f0c383",51,160,5,5);fill(bg,"#f0c383",61,160,5,5);fill(bg,"#f0c383",71,160,5,5);
    fill(bg,"#8b694a",242,183,13,8);fill(bg,"#d2ad73",241,181,15,3);
    fill(bg,"#8b694a",128,177,3,10);fill(bg,"#ba965e",122,173,15,6);fill(bg,"#e6ca88",123,174,13,1);
    for(const [a,b] of [[2,8],[21,8]]) {
      const X=a*T+7,Y=b*T;
      fill(bg,"#806a49",X,Y-6,2,17);fill(bg,"#f5dfa0",X-2,Y-8,6,5);fill(bg,"#7a634c",X-3,Y-9,8,2);
    }
    fill(bg,"#a6845a",0,218,384,6); fill(bg,"#bf9d6a",0,218,384,2);
  }
  function paint() {
    ctx.drawImage(back,0,0);
    const X=Math.round(px), Y=Math.round(py), f=walking?Math.floor(tick/2)%2:0;
    const duck=305+Math.round(Math.sin(breeze*Math.PI/36)*16), bob=Math.floor(breeze/3)%2;
    for(const [wx,wy,v] of [[280,170,1],[315,184,2],[339,173,3],[299,194,5]]) {
      const shimmer=(breeze+v*3)%8;
      if(shimmer<6)fill(ctx,"#bce1caa0",wx+shimmer,wy,4+shimmer,1);
    }
    fill(ctx,"#4a8680",duck-6,178+bob,15,2);
    fill(ctx,"#e2d7a6",duck-4,175+bob,9,4);
    fill(ctx,"#fff0be",duck+1,172+bob,5,5);
    fill(ctx,"#ae744c",duck+6,175+bob,2,1);
    fill(ctx,"#4f4a47",duck+4,173+bob,1,1);
    for (const [fx,fy,i] of [[50,144,0],[121,167,1],[217,136,2]]) {
      const t=(breeze+i*13)%24, a=fx+Math.round(Math.sin(t/4)*9);
      const b=fy+Math.round(Math.cos(t/4)*4);
      fill(ctx,i%2?"#f3d398":"#e9aa93",a,b,2,1);
      if(t%2)fill(ctx,"#fff0bd",a+2,b-1,1,2);
    }
    fill(ctx,"#85935d",X-5,Y-1,11,4);
    fill(ctx,"#544943",X-4,Y-4,3,f?4:3);fill(ctx,"#544943",X+2,Y-4,3,f?3:4);
    fill(ctx,"#655b73",X-5,Y-10,11,7);fill(ctx,"#9b84a0",X-4,Y-9,8,4);
    fill(ctx,"#614c3c",X-5,Y-17,11,8);fill(ctx,"#edbf8f",X-4,Y-16,9,6);
    if(facing===0)fill(ctx,"#75513b",X-4,Y-15,9,6);
    else {
      const d=facing===1?-2:facing===3?3:0;
      fill(ctx,"#594236",X-2+d,Y-13,1,1);
      if(facing===2)fill(ctx,"#594236",X+2,Y-13,1,1);
    }
    fill(ctx,"#8e5948",X-5,Y-18,11,4);fill(ctx,"#d49a65",X-4,Y-19,9,2);fill(ctx,"#a96950",X-6,Y-15,13,1);
  }
  function nearby() {
    return shops.find(s=> Math.abs(s.x-x)+Math.abs(7-y)<=1);
  }
  function hud() {
    const s=nearby();
    enter.disabled=!s || Boolean(walking);
    for(const other of shops) other.node.classList.toggle("is-near",s===other);
  }
  function bfs(a,b) {
    if(!walkable(a,b))return [];
    const start=y*W+x, target=b*W+a, seen=new Map([[start,-1]]), queue=[start];
    for(let i=0;i<queue.length&&!seen.has(target);i++) {
      const n=queue[i], X=n%W,Y=Math.floor(n/W);
      for(const [dx,dy] of direction) {
        const xx=X+dx,yy=Y+dy, nn=yy*W+xx;
        if(!seen.has(nn)&&walkable(xx,yy)){seen.set(nn,n);queue.push(nn);}
      }
    }
    if(!seen.has(target))return [];
    const path=[];
    for(let n=target;n!==start;n=seen.get(n)) path.push([n%W,Math.floor(n/W)]);
    return path.reverse();
  }
  function walk(t) {
    frame=0;
    if (root.hidden || root.closest("[hidden]")) { walking=null; route=[]; arrived=null; return; }
    if(!walking) {
      if(!route.length) {
        paint(); hud();
        const go=arrived; arrived=null;
        if(go)go();
        return;
      }
      const [xx,yy]=route.shift();
      facing=xx<x?1:xx>x?3:yy<y?0:2;
      walking={xx,yy,fromX:px,fromY:py,t};
    }
    const s=walking,p=motion.matches?1:Math.min(1,(t-s.t)/95);
    px=s.fromX+(s.xx*T+8-s.fromX)*p;py=s.fromY+(s.yy*T+8-s.fromY)*p;
    if(p===1){x=s.xx;y=s.yy;walking=null;}
    tick++;paint();hud();
    frame=requestAnimationFrame(walk);
  }
  function enqueue(path, done=null) {
    if(walking){x=walking.xx;y=walking.yy;px=x*T+8;py=y*T+8;walking=null;}
    route=path;arrived=done;
    if(!frame)frame=requestAnimationFrame(walk);
  }
  function moveTo(xx,yy,done=null) {
    if(!walkable(xx,yy))return;
    if(walking){x=walking.xx;y=walking.yy;px=x*T+8;py=y*T+8;walking=null;}
    const path=bfs(xx,yy);
    if(!path.length&&(xx!==x||yy!==y))return;
    enqueue(path,done);
  }
  function step(dir) {
    if(walking || route.length)return;
    const [dx,dy]=direction[dir]; facing=dir;
    if(walkable(x+dx,y+dy))enqueue([[x+dx,y+dy]]);
    else paint();
  }
  function approach(s) {moveTo(s.x,7,()=>onOpen?.(s.place,s.node));}
  canvas.addEventListener("click",ev=>{
    const box=canvas.getBoundingClientRect();
    const a=Math.floor((ev.clientX-box.left)*W/box.width), b=Math.floor((ev.clientY-box.top)*H/box.height);
    const shop=shops.find(s=>Math.abs(s.x-a)<=1 && b>=2 && b<=7);
    if(shop)approach(shop); else moveTo(a,b);
  });
  canvas.addEventListener("keydown",ev=>{
    if(ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey)return;
    const k=ev.key.length===1?ev.key.toLowerCase():ev.key;
    if(Object.hasOwn(keys,k)){ev.preventDefault();step(keys[k]);}
    else if(k==="Enter"||k==="e"||k===" ") {
      ev.preventDefault();
      const s=nearby(); if(s&&!walking)onOpen?.(s.place,canvas);
    }
  });
  for(const button of root.querySelectorAll("[data-step]"))button.addEventListener("click",()=>step(keyNames[button.dataset.step]));
  enter.onclick=()=>{const s=nearby();if(s&&!walking)onOpen?.(s.place,enter);};
  function drawPage(scrollFocus=false) {
    if(frame)cancelAnimationFrame(frame);
    frame=0;walking=null;route=[];arrived=null;x=11;y=11;px=x*T+8;py=y*T+8;facing=2;
    const shown=entries.slice(page*MAX,page*MAX+MAX);
    doors.replaceChildren();
    shops=shown.map((place,i)=>{
      const x=positions[shown.length][i], node=document.createElement("button");
      node.type="button";node.className="nt-village-shop";node.dataset.villageShop="";
      node.style.left=(x+.5)/W*100+"%";node.style.top=7.02/H*100+"%";
      const name=document.createElement("span");name.textContent=place.name;node.append(name);
      node.setAttribute("aria-haspopup","dialog");
      node.title=place.name;node.setAttribute("aria-label",place.name+(place.sample?" 샘플 후기":" 방문 후기"));
      doors.append(node);
      const s={place,x,node};node.onclick=()=>approach(s);return s;
    });
    const pages=Math.ceil(entries.length/MAX);
    pageBox.hidden=pages<=1;
    prev.disabled=page<=0;next.disabled=page>=pages-1;
    block.textContent=(page+1)+" / "+pages+" 골목";
    scenery();paint();hud();
    if(scrollFocus) (shops[0]?.node||canvas).focus({preventScroll:true});
  }
  prev.onclick=()=>{if(page>0){page--;drawPage(true);}};
  next.onclick=()=>{if((page+1)*MAX<entries.length){page++;drawPage(true);}};
  function render(places,area,callback,{force=false}={}) {
    root.hidden=!places.length&&!force;
    onOpen=callback;
    const signature=JSON.stringify([area,places.map(p=>[p.name,p.address,p.visitedOn,p.sample])]);
    if(signature===token)return;
    token=signature;entries=places;city=area;page=0;drawPage();
  }
  window.newTableVillage={available:true,render};
})();