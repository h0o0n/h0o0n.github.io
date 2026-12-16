(() => {
  "use strict";
  const tone=(ctx,lamps,{inside=false}={})=>{
    const {width:w,height:h}=ctx.canvas;
    let image;
    try{image=ctx.getImageData(0,0,w,h);}catch{return;}
    const pixels=image.data;
    // Lighting is baked into the scenery layer once per scene, not redrawn on every step.
    const stride=2;
    for(let y=0;y<h;y+=stride) for(let x=0;x<w;x+=stride){
      let amber=0,blue=0;
      for(const [lx,ly,rx,ry,gain,cool] of lamps){
        const xx=(x+.5-lx)/rx, yy=(y+.5-ly)/ry;
        const fall=xx*xx+yy*yy;
        if(fall<1){
          const weight=(1-fall)*(1-fall)*gain;
          if(cool)blue=Math.max(blue,weight);else amber=Math.max(amber,weight);
        }
      }
      amber=Math.min(1,Math.round(amber*12)/12);
      blue=Math.min(.9,Math.round(blue*10)/10);
      const open=inside ? .52 : .44;
      const haze=(1-y/h)*(inside?2:12);
      const edge=(Math.abs((x-w/2)/(w/2))**3+Math.abs((y-h/2)/(h/2))**4)*(inside ? .037 : .064);
      const dither=((x+y*3)%5===0)?1:-1;
      for(let dy=0;dy<stride&&y+dy<h;dy++)for(let dx=0;dx<stride&&x+dx<w;dx++){
        const i=((y+dy)*w+x+dx)*4;
        if(!pixels[i+3])continue;
        const [r,g,b]=[pixels[i],pixels[i+1],pixels[i+2]];
        pixels[i]=r*(open+amber*.49+blue*.07-edge)+5+amber*19+dither;
        pixels[i+1]=g*(open+.035+amber*.43+blue*.17-edge)+8+amber*9+dither;
        pixels[i+2]=b*(open+.16+amber*.24+blue*.26-edge)+19+haze+blue*10+dither;
      }
    }
    ctx.putImageData(image,0,0);
  };
  window.newTableDusk={tone};
})();