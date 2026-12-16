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
  const districtStyle=()=> /부산|인천|울산|포항|강릉|여수|목포/u.test(city)?"harbor":
    /제주|서귀포/u.test(city)?"island":/서울|대구|대전|광주|수원/u.test(city)?"city":
    /성남|과천|하남|용인/u.test(city)?"park":"village";
  const lake=(a,b)=>a>=17 && a<=22 && b>=10 && b<=12 && !((a===17||a===22)&&b===12);
  const treeTiles=[[1,2],[2,1],[3,0],[7,1],[9,0],[11,1],[13,0],[15,1],[19,0],[22,1],[23,2],[1,5],[22,5],[1,11],[2,12],[4,12],[7,11],[16,12],[22,9],[23,11]];
  const cartTiles=[[3,10],[4,10],[15,11]];
  const isPath=(a,b)=> (b===8 && a>0 && a<23) || (a>=10 && a<=11 && b>=8) ||
    (b===9 && a>=3 && a<=19) || shops.some(s=>s.entryX===a && b===7);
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
  function shopKind(name,index) {
    return /파도|횟집|해산물|조개/u.test(name)?2:/국수|냉면|우동|라멘|면옥/u.test(name)?1:
      /카츠|돈까스|돈가스/u.test(name)?0:/카페|커피|빵/u.test(name)?3:index%4;
  }
  function shop(s) {
    const X=s.x*T+8,Y=30,type=s.type;
    const r=(c,x,y,w,h)=>fill(bg,c,X+x,Y+y,w,h);
    const shadow="#54744f65",line="#604b4d",gold="#f9d49a";
    const ground=()=>{
      r(shadow,-33,65,69,7);r("#a17e62",-23,64,46,4);r("#d1b380",-21,64,42,2);
      r("#e8c990",-12,68,24,4);r("#ad8b64",-12,71,24,1);
    };
    const lantern=(x,y,c="#e87962")=>{
      r(line,x,y,1,4);r("#774742",x-2,y+3,5,7);r(c,x-3,y+4,7,4);r(gold,x-1,y+5,3,2);
      r(line,x,y+10,1,2);
    };
    const panel=(x,y,w,h,variant)=>{
      r("#5f4745",x-1,y-1,w+2,h+2);r(variant?"#b89773":"#c7aa75",x,y,w,h);
      r("#ffdf9d",x+2,y+2,w-4,h-4);
      r("#f8edbb",x+3,y+2,w-6,2);
      r("#a68056",x+Math.floor(w/2),y+1,1,h-2);
      r("#a68056",x+1,y+Math.floor(h/2),w-2,1);
    };
    const flower=(x,y,c)=>{
      r("#4a6b5290",x-4,y+6,10,3);r("#a46258",x-2,y+1,6,6);r("#e49b75",x-3,y,8,2);
      r("#426b51",x-2,y-4,6,5);r("#80985d",x,y-5,2,5);r(c,x-1,y-7,4,2);
    };
    const door=(x,y,w,h,c)=>{
      r(line,x-2,y-2,w+4,h+3);r(c,x,y,w,h);
      r("#f3cf88",x+2,y+2,w-4,8);r("#ffe8a6",x+2,y+2,w-4,1);
      r("#794f49",x+2,y+14,w-4,5);r(gold,x+w-3,y+12,2,2);
    };
    ground();
    if(type===0) {
      // Hearth house: a tall terracotta gable, timber frame and split cloth curtain.
      r("#563d43",-25,27,50,38);r("#f2d79b",-23,30,46,33);
      r("#aa6b57",-24,49,48,2);r("#be8c63",-23,62,46,2);
      for(const x of [-23,-9,9,21])r("#9d664e",x,28,2,36);
      r("#bd7e58",18,8,7,17);r("#875345",17,7,9,3);r("#dc9e74",18,9,4,9);
      for(let i=0;i<8;i++) {
        const w=6+i*7;
        r("#684347",-Math.ceil(w/2)-2,5+i*3,w+4,5);
        r(i%2?"#b67656":"#d79065",-Math.ceil(w/2),5+i*3,w,2);
        if(i>2)for(let x=-Math.floor(w/2)+4;x<w/2-1;x+=8)r("#a9644d",x,7+i*3,1,2);
      }
      r("#8a5046",-32,28,64,4);r("#e2a576",-26,27,52,2);
      panel(-20,37,9,14,false);panel(12,37,9,14,false);
      door(-6,46,12,20,"#9e695a");
      r("#774e46",-9,36,18,2);
      r("#a95356",-8,38,7,10);r("#bd6460",1,38,7,10);
      r("#f7d988",-6,40,3,1);r("#f7d988",3,40,3,1);
      lantern(-26,35);lantern(25,35);
      flower(-22,61,"#f3b489");flower(23,61,"#e9ae99");
    } else if(type===1) {
      // Noodle counter: a low jade roof and wide glowing walk-up window.
      r("#42594c",-30,28,60,37);r("#e2d2a4",-28,32,56,31);
      r("#88a078",-28,55,56,7);
      for(let i=0;i<6;i++){
        const w=33+i*5;
        r("#47654f",-Math.floor(w/2),8+i*4,w,5);
        r(i%2?"#669579":"#92ae84",-Math.floor(w/2)+1,8+i*4,w-2,2);
        for(let x=-Math.floor(w/2)+5;x<w/2-1;x+=8)r("#557d66",x+(i%2)*2,10+i*4,1,2);
      }
      r("#d5bc87",-17,7,34,2);r("#40584b",-34,30,68,4);r("#c6b280",-32,30,64,1);
      panel(-25,39,28,15,false);
      r("#9b785c",-27,52,32,4);
      for(let x=-22;x<=-9;x+=10){
        r("#b77456",x,46,6,4);r("#fff0b1",x,46,6,1);r("#fff6ce",x+2,43,1,2);
      }
      door(9,42,13,23,"#6f8467");
      r("#6c7256",7,36,18,2);
      for(let x=7;x<=22;x+=5){r("#e5dec0",x,38,4,5);r("#9eb094",x,40,4,1);}
      r("#695247",-30,56,8,7);r("#e0b777",-29,56,6,5);r("#8a6754",-28,58,4,1);
      flower(29,60,"#ead7a8");
    } else if(type===2) {
      // Harbor kitchen: a blue upper storey, projecting awning and illustrated fish sign.
      r("#424d63",-23,15,46,50);r("#829ca6",-21,18,42,42);
      for(let y=20;y<=59;y+=5)r("#5d788b",-20,y,40,1);
      r("#4e5a73",-26,12,52,4);r("#526d8d",-21,6,42,6);r("#7897b1",-17,3,34,4);
      r("#9baec0",-16,4,32,1);r("#e9d2a0",-25,16,50,2);
      panel(-11,21,22,13,true);r("#3b5169",-13,33,26,2);
      r("#43506b",-30,39,60,8);
      for(let x=-28;x<29;x+=7)r(x%2===0?"#e3c593":"#668fa2",x,39,6,6);
      r("#d8c5a0",-21,47,42,16);
      door(-7,47,14,18,"#64758d");panel(-18,49,7,9,true);panel(12,49,7,9,true);
      r("#a48c69",-28,64,56,5);
      for(let x=-26;x<29;x+=7)r("#7d695e",x,65,1,3);
      r("#6f635b",25,30,2,22);r("#62556c",26,34,12,9);r("#d5bb88",27,35,10,7);
      r("#628c91",29,37,5,3);r("#628c91",34,36,2,5);r("#55475a",30,38,1,1);
      r("#a6785e",-30,58,7,7);r("#d7ae75",-29,58,5,1);r("#8c6556",-28,60,3,3);
      flower(24,60,"#e1b5ad");
    } else {
      // Small bakery-style shop: a stepped parapet, plum canopy and bay window.
      r("#6a4d61",-27,22,54,44);r("#d7b59c",-25,25,50,38);
      r("#8a6074",-20,13,40,12);r("#a67d8b",-22,16,44,7);
      r("#dfb6a5",-16,14,32,2);
      r("#695265",-28,31,56,3);r("#e6c698",-27,32,54,1);
      for(let i=0;i<9;i++)r(i%2?"#a36d85":"#c5929d",-26+i*6,34,5,7);
      panel(-22,42,22,14,true);r("#c19b81",-25,56,27,4);
      door(7,42,13,24,"#8e626f");
      lantern(-28,40,"#e8a09b");
      r("#716757",25,53,3,12);r("#bba688",23,51,7,7);r("#82674c",24,52,5,1);
      flower(-22,61,"#f6c2a9");flower(27,62,"#e6cf94");
    }
  }
  function farView(mode) {
    const f=(c,x,y,w,h)=>fill(bg,c,x,y,w,h);
    if(mode==="city") {
      f("#767f8a",0,0,384,32);f("#939aa0",0,2,384,8);
      for(const [i,x,w,h] of [[0,3,25,29],[1,28,31,20],[2,61,44,30],[3,107,30,18],[4,142,27,37],[5,173,40,26],[6,221,36,35],[7,262,24,19],[8,292,41,33],[9,335,47,24]]) {
        f("#546175",x,31-h,w,h);
        f(i%2?"#7d8497":"#8990a2",x+2,33-h,w-4,h-4);
        f("#9da4b3",x+3,33-h,w-6,2);
        for(let wy=37-h;wy<28;wy+=5)for(let wx=x+5;wx<x+w-4;wx+=6)f(i%3?"#d4bb95":"#aac4c3",wx,wy,2,2);
      }
      f("#b9a88d",0,28,384,5);f("#e2cc9d",0,29,384,1);
    } else if(mode==="harbor") {
      f("#4f8795",0,0,384,35);f("#79a8aa",0,0,384,9);f("#6097a1",0,13,384,12);
      for(const [x,y,w] of [[1,14,16],[35,9,14],[284,7,19],[327,15,21],[357,20,7],[203,18,12]]) f("#abccc1",x,y,w,1);
      for(const [x,y,w] of [[42,12,26],[117,17,36],[259,14,28],[333,21,23]]) {
        f("#3d666f",x-2,y+7,w+4,3);f("#d6bc90",x,y+3,w,5);f("#80615c",x+2,y+7,w-4,2);
        f("#e9d6a8",x+6,y,w-14,5);f("#5e787b",x+11,y-5,1,7);
      }
      f("#a4866d",0,31,384,5);f("#d3ab80",0,31,384,2);
      for(let x=4;x<381;x+=10)f("#886e62",x,32,1,4);
    } else if(mode==="island") {
      f("#7a9c8c",0,0,384,35);f("#8fa998",0,0,384,6);
      for(let x=2;x<387;x+=12){const y=10+noise(x,4)%10;f("#657e74",x,y,11,34-y);f("#a3b2a2",x,y,9,2);}
      for(const x of [22,105,192,280,355]){f("#59685f",x,16,15,14);f("#a8ad83",x+2,14,10,3);}
    } else if(mode==="park") {
      f("#8ea987",0,0,384,33);
      for(let x=0;x<=384;x+=11){ const y=4+Math.abs(Math.round(Math.sin(x/44)*13));f("#759871",x,y,12,31-y);}
      for(const x of [18,67,111,173,229,277,338,378]){
        f("#795d67",x,18,2,13);f("#b98d93",x-5,13,12,10);f("#ebbbad",x-4,11,9,7);f("#f1cab6",x-2,12,4,3);
      }
      f("#c5bc87",0,30,384,4);
    }
  }
  function terrainDetail(mode) {
    const f=(c,x,y,w,h)=>fill(bg,c,x,y,w,h);
    if(mode==="city") {
      f("#7a807e",271,160,89,43);f("#a9a69a",274,162,83,38);
      for(let x=276;x<355;x+=7)for(let y=164;y<198;y+=6)f((x+y)%3?"#a09d93":"#beb4a1",x,y,5,4);
      f("#6c777b",298,167,27,26);f("#d1c5a8",300,167,23,3);f("#6f9f9e",302,171,19,17);
      f("#abc1ab",311,169,2,12);f("#cbe4c3",307,173,10,1);
      f("#d4ba8d",277,170,13,8);f("#606d70",278,178,11,3);f("#d3b483",339,185,14,8);
      for(let x=281;x<350;x+=32){f("#72665d",x,165,2,11);f("#eee1aa",x-2,164,6,3);}
      f("#d5c09e",34,161,46,22);f("#8b5d5e",35,157,43,8);
      for(let x=38;x<77;x+=10)f("#f2d5ae",x,158,5,5);
    } else if(mode==="harbor") {
      f("#a28b6b",271,162,90,4);f("#bda27a",271,162,90,2);
      for(let x=275;x<360;x+=8)f("#75665d",x,163,1,4);
      f("#54757b",274,177,15,4);f("#eee1ae",275,175,13,4);f("#96584d",277,179,9,2);f("#375762",280,166,1,10);
      f("#54757b",329,184,17,4);f("#d6c3a0",330,182,15,3);f("#a76e55",332,185,11,2);
      f("#77786b",345,172,5,3);f("#d9c28c",346,171,3,1);
    } else if(mode==="island") {
      for(const [x,y] of [[28,149],[62,156],[245,164],[347,145]]) {
        f("#676f66",x,y,12,7);f("#899587",x+1,y-2,10,5);f("#a5a78e",x+3,y-1,5,2);
      }
    } else if(mode==="park") {
      f("#98664c",270,102,37,3);f("#b79060",272,101,33,2);
      for(const [x,y] of [[48,150],[88,174],[225,161],[248,140],[301,215],[359,142]]) {
        f("#75985d",x,y,8,4);f("#c9958e",x+2,y-1,3,2);f("#e0b39b",x+5,y+1,3,2);f("#ecceb0",x+1,y+2,2,1);
      }
    }
  }
  function scenery() {
    const mode=districtStyle();
    const grass=mode==="harbor"?["#8da58a","#92a88c"]:mode==="city"?["#aeb292","#b4b899"]:mode==="island"?["#98ae91","#a2b49a"]:mode==="park"?["#a5bb77","#b0c07f"]:["#9fb478","#a5b77b"];
    fill(bg,grass[0],0,0,384,224);
    for(let b=0;b<H;b++) for(let a=0;a<W;a++) {
      const z=noise(a,b), X=a*T, Y=b*T;
      if (lake(a,b)) {
        fill(bg,"#83a38c",X,Y,16,16);
        fill(bg,(a+b)%3?"#589f9c":"#63aaa1",X+(a===17?2:0),Y+(b===10?3:0),a===17||a===22?14:16,b===12?12:16);
        if(z%2) fill(bg,"#90c5af",X+3,Y+5+(z%6),7,1);
        if(z%7===0){fill(bg,"#6f9d65",X+3,Y+8,7,4);fill(bg,"#ebe0b0",X+6,Y+7,2,2);}
      } else if(isPath(a,b)) {
        fill(bg,"#bd9f75",X,Y,16,16); fill(bg,(z%4===0?"#d9c699":"#d5be90"),X,Y+1,16,14);
        fill(bg,"#bf9f73",X+(z%9),Y+3+(z%9),3,1);
        if(z%5===0)fill(bg,"#ebd5a7",X+4,Y+8,5,1);
      } else {
        fill(bg,grass[z%5===0?1:0],X,Y,16,16);
        if(z%3){fill(bg,"#8ca568",X+(z%9),Y+6+z%7,3,1);fill(bg,"#89a264",X+5,Y+5+z%7,1,3); if(z%9===0)fill(bg,"#b5c187",X+9,Y+2,6,2);}
        if(z%7===0&&b>1) {
          fill(bg,"#728c53",X+9,Y+9,1,4);fill(bg,["#efd5a2","#f1d591","#df9884"][z%3],X+8,Y+8,3,2);
        }
      }
    }
    farView(mode);
    const fence1=mode==="city"?"#696974":mode==="harbor"?"#7f7462":"#9a774c",fence2=mode==="city"?"#b2ae9e":mode==="harbor"?"#bca186":"#c5a46a";
    fill(bg,fence1,16,27,353,3);fill(bg,fence2,16,23,353,3);
    for(let i=18;i<369;i+=17){fill(bg,fence1,i,21,3,13);fill(bg,fence2,i,20,3,2);}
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
    terrainDetail(mode);
    fill(bg,"#a6845a",0,218,384,6); fill(bg,"#bf9d6a",0,218,384,2);
    const lights=[
      [39,128,38,28,.93,false],[343,127,39,28,.83,false],
      [181,136,67,42,.34,false],[316,179,66,43,.37,true],
      [98,35,70,35,.34,true],[285,20,90,35,.32,true]
    ];
    for(const s of shops) {
      const x=s.x*T+8;
      lights.push([x-15,76,26,29,.94,false],[x+15,75,27,31,.83,false],
        [s.entryX*T+8,100,34,37,.78,false],[x,70,45,38,.63,true]);
    }
    window.newTableDusk?.tone(bg,lights);
  }
  function paint() {
    ctx.drawImage(back,0,0);
    const X=Math.round(px), Y=Math.round(py), f=walking?Math.floor(tick/2)%2:0;
    const duck=305+Math.round(Math.sin(breeze*Math.PI/36)*16), bob=Math.floor(breeze/3)%2;
    if(districtStyle()!=="city") {
    for(const [wx,wy,v] of [[280,170,1],[315,184,2],[339,173,3],[299,194,5]]) {
      const shimmer=(breeze+v*3)%8;
      if(shimmer<6)fill(ctx,"#8bb2bca6",wx+shimmer,wy,4+shimmer,1);
    }
    fill(ctx,"#4a8680",duck-6,178+bob,15,2);
    fill(ctx,"#a0ad9a",duck-4,175+bob,9,4);
    fill(ctx,"#c4cfb3",duck+1,172+bob,5,5);
    fill(ctx,"#ae744c",duck+6,175+bob,2,1);
    fill(ctx,"#4f4a47",duck+4,173+bob,1,1);
    }
    for (const [fx,fy,i] of [[50,144,0],[121,167,1],[217,136,2]]) {
      const t=(breeze+i*13)%24, a=fx+Math.round(Math.sin(t/4)*9);
      const b=fy+Math.round(Math.cos(t/4)*4);
      fill(ctx,i%2?"#f3d398":"#e9aa93",a,b,2,1);
      if(t%2)fill(ctx,"#e8c683a6",a+2,b-1,1,2);
    }
    const r=(c,a,b,w,h)=>fill(ctx,c,X+a,Y+b,w,h), hop=walking && f ? -1:0;
    r("#637d5a70",-7,0,15,3);r("#78906480",-5,-2,11,5);
    r("#403c4b",-4,-5,4,f?5:4);r("#403c4b",1,-5,4,f?4:5);
    r("#6d5260",-3,-3,2,2);r("#6d5260",2,-3,2,2);
    r("#3e4c52",-6,-12+hop,13,8);r("#648b84",-5,-11+hop,11,5);
    r("#8fb29d",-5,-11+hop,6,2);
    r("#c99172",-7,-9+hop,2,3);r("#c99172",6,-9+hop,2,3);
    r("#6b5155",-5,-14+hop,11,4);r("#ba7874",-5,-13+hop,10,2);
    r("#d29381",4,-12+hop,3,4);
    r("#55414d",-6,-20+hop,12,8);r("#c89074",-5,-18+hop,11,6);
    if(facing===0) {
      r("#65505b",-5,-18+hop,10,6); r("#b48d67",-4,-11+hop,8,5);
      r("#e0bd88",-4,-11+hop,7,1);r("#664e54",-2,-9+hop,4,1);
    } else {
      const d=facing===1?-2:facing===3?2:0;
      r("#eed0a1",-4+d,-18+hop,8,5);
      r("#56454e",-2+d,-16+hop,1,1);
      if(facing===2)r("#56454e",2,-16+hop,1,1);
      r("#d48f78",-3+d,-14+hop,2,1);r("#d48f78",2+d,-14+hop,2,1);
    }
    r("#6d5356",-8,-21+hop,16,3);
    r("#b8906d",-7,-22+hop,14,2);r("#e3c08b",-5,-25+hop,10,3);
    r("#e9cb92",-4,-26+hop,7,2);r("#6d897c",-5,-23+hop,10,1);
    r("#f4d9a0",-7,-22+hop,10,1);r("#daaa81",5,-22+hop,2,1);
  }
  function nearby() {
    return shops.find(s=> Math.abs(s.entryX-x)+Math.abs(7-y)<=1);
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
  function approach(s) {moveTo(s.entryX,7,()=>onOpen?.(s.place,s.node));}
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
      const type=shopKind(place.name,i);
      const s={place,x,node,type,entryX:x+(type===1||type===3?1:0)};node.onclick=()=>approach(s);return s;
    });
    const pages=Math.ceil(entries.length/MAX);
    pageBox.hidden=pages<=1;
    prev.disabled=page<=0;next.disabled=page>=pages-1;
    block.textContent=(page+1)+" / "+pages+" 골목";
    root.dataset.districtStyle=districtStyle();
    scenery();paint();hud();
    doors.dispatchEvent(new CustomEvent("nt-village-preview-shops",{bubbles:true,detail:shops.map(({node,place})=>({node,place}))}));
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