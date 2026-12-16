(() => {
  "use strict";
  const mk = (parent,name) => { const c=document.createElement("canvas"); c.className=name; parent.append(c); return c; };
  const rect=(ctx,color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),w,h);};
  const palettes=[
    {wall:"#e5b276", dark:"#724e52", floor:"#a77352", light:"#d09969", cloth:"#b75049", seam:"#714b49", trim:"#f0c887", plant:"#55846b", glass:"#99c6b3", shirt:"#c96155", skin:"#edb380", hair:"#573946"},
    {wall:"#d0ba84", dark:"#465a58", floor:"#8a674d", light:"#b38c5f", cloth:"#558676", seam:"#604b46", trim:"#ebd39a", plant:"#658e67", glass:"#a3c9ab", shirt:"#648b7e", skin:"#d99871", hair:"#4c3d49"},
    {wall:"#d3a996", dark:"#675068", floor:"#91664e", light:"#bd8968", cloth:"#88699c", seam:"#674759", trim:"#f1c391", plant:"#708a6f", glass:"#9ab6b6", shirt:"#9b79a1", skin:"#e7a47c", hair:"#645063"}
  ];
  const choose = place => {
    if (/파도|생선|횟집|해산물/u.test(place.name)) return palettes[1];
    if (/국수|면|카페|커피/u.test(place.name)) return palettes[2];
    return palettes[Array.from(place.name).reduce((n,s)=>n+s.codePointAt(0),0)%3];
  };
  function person(c,x,y,p,{keeper=false,t=0,scale=1,back=false}={}) {
    const R=(col,a,b,w,h)=>rect(c,col,x+a*scale,y+b*scale,w*scale,h*scale);
    const step=t%2;
    R("#57465064",-7,-1,15,3);
    R("#443d4b",-4,-5,4,4+step);R("#443d4b",1,-5,4,5-step);
    R("#724d55",-3,-3,2,2);R("#724d55",2,-3,2,2);
    R(keeper?p.dark:"#3e4c52",-6,-12,13,8);
    R(keeper?p.shirt:"#648b84",-5,-11,11,5);
    R(keeper?p.trim:"#8fb29d",-4,-11,8,keeper?7:2);
    R(p.skin,-7,-9,2,3);R(p.skin,6,-9,2,3);
    if(keeper){R(p.dark,-2,-8,4,1);R("#faf0bf",-1,-9,2,1);}
    else {R("#b17678",-5,-13,10,2); R("#d29381",4,-12,3,4);}
    R(keeper?p.hair:"#59444f",-6,-21,12,9);
    R(keeper?p.skin:"#efcb9e",-4,-19,9,7);
    if(back){
      R("#65505b",-5,-18,10,6);R("#b48d67",-4,-11,8,5);R("#e0bd88",-4,-11,7,1);R("#664e54",-2,-9,4,1);
    } else {
      R("#4b3440",-2,-16,1,1);R("#4b3440",2,-16,1,1);
      R("#d58c7b",-3,-14,2,1);R("#d58c7b",2,-14,2,1);
    }
    if(keeper){
      R("#867184",-6,-24,13,4);R(p.trim,-5,-25,11,3);
      R("#fbdfab",-4,-27,8,3);R("#fef0c7",-3,-28,6,2);R("#bc9d77",-5,-23,11,1);
    } else {
      R("#6d5356",-8,-21,16,3);R("#b8906d",-7,-22,14,2);R("#e3c08b",-5,-25,10,3);
      R("#e9cb92",-4,-26,7,2);R("#6d897c",-5,-23,10,1);R("#f4d9a0",-7,-22,10,1);
    }
  }
  function windowBox(c,x,y,p) {
    rect(c,"#4d3b4a",x,y,32,33);rect(c,p.trim,x+2,y+2,28,27);rect(c,p.glass,x+4,y+3,24,24);
    rect(c,"#e2e2ae",x+4,y+3,24,7);
    rect(c,"#80a58b",x+4,y+17,24,10);rect(c,"#97b696",x+6,y+13,9,13);
    rect(c,"#acd0a3",x+17,y+11,10,15);
    rect(c,"#faf1c59e",x+7,y+6,3,19);rect(c,"#f5e4b294",x+12,y+4,2,12);
    rect(c,p.seam,x+15,y+2,2,28);rect(c,p.seam,x+3,y+13,26,2);
    rect(c,p.dark,x-2,y+29,36,4);
  }
  function floor(c,p) {
    rect(c,"#4b3745",0,0,320,172);
    rect(c,p.wall,7,8,306,50);
    rect(c,p.trim,7,8,306,3);
    rect(c,p.dark,7,53,306,6);
    for(let x=8;x<313;x+=12)rect(c,"#fff0b628",x,38,1,15);
    rect(c,p.floor,7,59,306,103);
    for(let y=60,row=0;y<161;y+=8,row++) {
      rect(c,row%2?p.light:p.floor,8,y,304,7);rect(c,p.seam,8,y+7,304,1);
      for(let x=(row%2)*12+9;x<309;x+=25){
        rect(c,"#704a475a",x,y+1,1,6);rect(c,"#f4c88d60",x+4,y+4,9,1);
      }
    }
    rect(c,"#493744",7,160,306,6);rect(c,p.dark,7,9,4,153);rect(c,p.dark,308,9,5,153);
    rect(c,p.seam,140,136,41,25);rect(c,p.cloth,143,137,35,22);
    rect(c,p.trim,146,140,29,1);rect(c,p.trim,146,156,29,1);
    for(let x=148;x<174;x+=6)rect(c,p.trim,x,148,2,2);
    rect(c,p.seam,143,160,36,10);rect(c,p.light,145,162,32,5);
  }
  function pot(c,x,y,p) {
    rect(c,"#614549",x-6,y+2,16,4);rect(c,"#855759",x-4,y-2,13,7);
    rect(c,"#b57763",x-6,y-4,17,3);rect(c,p.plant,x-4,y-13,4,8);
    rect(c,p.plant,x+5,y-15,4,10);rect(c,"#91a77c",x+1,y-17,3,13);
    rect(c,"#aac08f",x-3,y-14,2,4);
  }
  function dishes(c,x,y,p,large=false) {
    rect(c,p.seam,x,y+3,large?17:11,4);rect(c,"#ead8b0",x+1,y+2,large?15:9,3);
    rect(c,large?"#b55f46":"#e7b480",x+2,y,large?13:7,3);
    rect(c,"#f1d196",x+3,y,large?8:4,1);
    if(large) {rect(c,"#75865d",x+10,y+1,4,2);rect(c,"#df9765",x+4,y+2,3,1);}
  }
  function table(c,x,y,p) {
    rect(c,"#634a4a66",x-5,y+21,48,8);
    rect(c,p.dark,x+1,y+11,5,12);rect(c,p.dark,x+32,y+11,5,12);
    rect(c,p.seam,x-3,y-1,43,16);rect(c,p.trim,x,y,37,10);
    rect(c,p.cloth,x+15,y-1,8,15);rect(c,p.trim,x+17,y+2,4,1);
    dishes(c,x+5,y+1,p);dishes(c,x+25,y+1,p);
    for(const s of [x+5,x+26]) {
      rect(c,p.seam,s,y+17,7,11);rect(c,p.light,s+1,y+17,5,5);
      rect(c,p.dark,s,y+25,7,2);
    }
  }
  function fixed(c,p) {
    floor(c,p);
    windowBox(c,34,16,p);windowBox(c,253,16,p);
    rect(c,"#473849",122,14,75,29);rect(c,p.dark,124,16,71,25);
    rect(c,p.trim,131,20,20,2);rect(c,p.trim,157,20,27,2);
    rect(c,"#f2deb4",131,25,12,1);rect(c,"#f2deb4",157,25,16,1);
    rect(c,"#f2deb4",131,29,15,1);rect(c,"#f2deb4",157,29,11,1);
    rect(c,"#d3aa84",132,35,9,1);rect(c,"#d3aa84",158,35,14,1);
    for(const x of [91,229]) {
      rect(c,p.dark,x,9,2,14);rect(c,"#ecc77c",x-6,22,14,5);rect(c,"#ffe4a1",x-4,27,10,3);
      rect(c,"#f9d38b45",x-10,30,22,18);
    }
    for(const x of [20,295])pot(c,x,63,p);
    for(const x of [69,213]) {
      rect(c,p.dark,x,49,42,32);rect(c,p.light,x+2,51,37,24);rect(c,p.seam,x+2,57,37,2);
      for(let i=0;i<4;i++){
        rect(c,p.trim,x+4+i*9,53,6,4);
        rect(c,i%2?p.cloth:p.dark,x+5+i*9,62,4,7);
      }
    }
    rect(c,"#5b414852",70,91,181,6);rect(c,p.dark,71,76,179,17);
    rect(c,p.trim,67,70,186,10);rect(c,p.light,70,80,180,5);
    for(let x=75;x<249;x+=13)rect(c,p.seam,x,84,1,8);
    dishes(c,95,71,p,true);dishes(c,209,71,p,true);
    rect(c,p.dark,186,68,10,8);rect(c,p.glass,188,68,6,4);
    for(const [x,y] of [[32,108],[86,121],[202,121],[254,108]])table(c,x,y,p);
    for(const [x,y] of [[17,148],[289,145]])pot(c,x,y,p);
    for(const x of [131,188]){rect(c,p.dark,x,102,5,8);rect(c,p.trim,x-1,100,7,3);}
  }
  function mount(parent,place) {
    const p=choose(place);
    const scene=mk(parent,"nt-room-scene");
    scene.width=320;scene.height=172;
    scene.setAttribute("aria-hidden","true");
    const ctx=scene.getContext("2d");
    if(!ctx)return;
    const layer=document.createElement("canvas");layer.width=320;layer.height=172;
    const g=layer.getContext("2d");if(!g)return;fixed(g,p);
    window.newTableDusk?.tone(g,[
      [48,32,42,44,.73,true],[269,33,44,42,.8,true],
      [95,38,61,72,1,false],[226,38,60,72,.96,false],
      [160,76,102,55,.82,false],[68,117,53,44,.63,false],
      [251,118,53,44,.60,false],[161,139,47,40,.38,false]
    ],{inside:true});
    const motion=matchMedia("(prefers-reduced-motion: reduce)").matches, t0=performance.now();
    function draw(t) {
      const dialog=parent.closest("dialog");
      if(!scene.isConnected || (!dialog?.open && t>t0+110))return;
      const ratio=motion?1:Math.min(1,Math.max(0,(t-t0-70)/385));
      ctx.drawImage(layer,0,0);
      person(ctx,160,71,p,{keeper:true});
      person(ctx,160,154-48*ratio,p,{back:true,t:ratio===1?0:Math.floor(ratio*8)});
      const steam=motion?0:Math.floor((t-t0)/165)%5;
      for (const x of [102,216]) {
        rect(ctx,"#fff5cdba",x-1,66-steam,2,2);
        rect(ctx,"#fff0cfa2",x+1,61-steam,1,3);
      }
      if(!motion && t-t0<8800)requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  }
  function portrait(parent,place) {
    const node=mk(parent,"nt-room-portrait"); node.width=32;node.height=32;node.setAttribute("aria-hidden","true");
    const c=node.getContext("2d");if(!c)return;
    const p=choose(place);
    rect(c,p.dark,0,0,32,32);rect(c,p.wall,2,2,28,28);
    rect(c,p.trim,3,4,26,2);person(c,16,29,p,{keeper:true});
  }
  window.newTableInterior={mount,portrait};
})();