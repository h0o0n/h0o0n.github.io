(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const canvas = get('art'), ctx = canvas.getContext('2d');
  const input = get('photo'), stage = get('stage'), save = get('save');
  const fields = ['region', 'headline', 'note', 'address'].map(get);
  const styles = { serif: 'StudioSerif, "Batang", "AppleMyungjo", serif', sans: 'StudioSans, "Malgun Gothic", sans-serif', round: 'StudioRound, "Malgun Gothic", sans-serif' };
  const state = { photo:null, x:0, y:0, zoom:1, source:'', loading:false, saving:false };
  const message = text => { get('status').textContent = text; };
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  const font = (size, which, title = false) => (which === 'serif' || (title && which === 'sans') ? 700 : 400) + ' ' + size + 'px ' + styles[which];
  let incoming = 0, frame = 0, revision = 0, drag, pendingUrl;
  function renderSoon() {
    const current = ++revision;
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { frame = 0; draw(); });
    loadFonts().then(() => { if (current === revision) draw(); });
  }
  function loadFonts() {
    const title = get('headline').value || '가게명';
    const other = [fields[0].value, fields[2].value, fields[3].value].join(' ') || '주소';
    return Promise.allSettled([document.fonts.load(font(90,get('title-font').value,true),title), document.fonts.load(font(34,get('body-font').value),other)]);
  }
  function photoBox() {
    const w = canvas.width, h = canvas.height, pic = state.photo;
    const scale = Math.max(w / pic.naturalWidth, h / pic.naturalHeight) * state.zoom;
    const width = pic.naturalWidth * scale, height = pic.naturalHeight * scale;
    return { width, height, dx:Math.max(0,(width-w)/2), dy:Math.max(0,(height-h)/2) };
  }
  function write(line, y, size, min, face, heading = false, left = 72) {
    if (!line) return y;
    let px = size;
    ctx.font = font(px, face, heading);
    const max = canvas.width - left - 72;
    const measure = ctx.measureText(line).width;
    if (measure > max) { px = Math.max(min, Math.floor(px * max / measure)); ctx.font = font(px, face, heading); }
    ctx.fillText(line, left, y, max);
    return y;
  }
  function draw() {
    if (!state.photo) return;
    const w = canvas.width, h = canvas.height, box = photoBox();
    ctx.fillStyle = '#202320'; ctx.fillRect(0,0,w,h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.photo, -box.dx + state.x*box.dx, -box.dy + state.y*box.dy, box.width, box.height);
    const [region,title,note,address] = fields.map(el => el.value.trim());
    if (!(region || title || note || address)) return;
    const headline=get('title-font').value, body=get('body-font').value;
    const below = (note ? 58 : 0) + (address ? 56 : 0), base = h-76-below;
    const lines = [
      { id:'region', text:region, y:base-(title ? 111 : 23), size:38, min:26, face:body },
      { id:'title', text:title, y:base, size:96, min:54, face:headline },
      { id:'note', text:note, y:base+64, size:40, min:28, face:body },
      { id:'address', text:address, y:h-74, size:32, min:24, face:body }
    ].filter(line => line.text);
    const gap=Number(get('line-gap').value), shift=Number(get('text-y').value);
    lines.forEach((line,i) => { line.y += shift - (lines.length-1-i)*gap; });
    const first=lines[0];
    const gradientTop=shift===0 && gap===0 ? h*.47 : Math.min(h*.47,Math.max(0,first.y-first.size-180));
    const gradient=ctx.createLinearGradient(0,gradientTop,0,h);
    gradient.addColorStop(0,'rgba(0,0,0,0)');
    gradient.addColorStop(.65,'rgba(0,0,0,.39)');
    gradient.addColorStop(1,'rgba(0,0,0,.78)');
    ctx.fillStyle=gradient; ctx.fillRect(0,0,w,h);
    ctx.textBaseline='alphabetic';
    ctx.fillStyle='#fff';
    for (const line of lines) {
      const pin=line.id==='region' && get('location-pin').checked;
      if (pin) drawPin(72,line.y-32);
      write(line.text,line.y,line.size,line.min,line.face,line.id==='title',pin ? 109 : 72);
    }
    if (get('divider').checked && (region || title) && (note || address)) {
      const top=lines.find(line=>line.id==='title') || lines.find(line=>line.id==='region');
      // With no title, the template places the rule below the would-be title baseline.
      ctx.fillRect(72,top.y+(title ? 22 : 45)+Math.min(gap,0)*.5,110,2);
    }
  }
  function drawPin(x,y) {
    ctx.save();
    ctx.translate(x,y); ctx.strokeStyle='#fff'; ctx.lineWidth=2.6;
    ctx.lineJoin='round'; ctx.beginPath(); ctx.moveTo(13,29);
    ctx.bezierCurveTo(10,25,2,18,2,12);
    ctx.bezierCurveTo(2,6,7,2,13,2);
    ctx.bezierCurveTo(19,2,24,6,24,12);
    ctx.bezierCurveTo(24,18,16,25,13,29);
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(13,12,3.3,0,Math.PI*2); ctx.stroke();
    ctx.restore();
  }
  function ratio() {
    const square = document.querySelector('input[name=ratio]:checked').value === 'square';
    canvas.height = square ? 1080 : 1350;
    get('dimensions').value = '1080 × ' + canvas.height;
    renderSoon();
  }
  function syncSave() { save.disabled = !state.photo || state.loading || state.saving; }
  async function pick(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type) && (file.type || !/\.(jpe?g|png|webp|avif|hei[cf])$/i.test(file.name))) {
      message('JPG, PNG, WebP, AVIF 또는 브라우저에서 지원하는 HEIC 사진을 골라주세요.'); return;
    }
    if (file.size > 30 * 1024 * 1024) { message('30 MB 이하의 사진을 골라주세요.'); return; }
    const ticket = ++incoming;
    if (pendingUrl) URL.revokeObjectURL(pendingUrl);
    const url = URL.createObjectURL(file);
    pendingUrl = url;
    const pic = new Image(); pic.src = url;
    state.loading = true; syncSave(); message('사진을 여는 중…');
    try {
      await pic.decode();
      if (ticket !== incoming) return;
      if (pic.naturalWidth * pic.naturalHeight > 65e6) throw Error('large');
      state.photo = pic; state.source=file.name.slice(0,file.name.lastIndexOf('.')) || file.name;
      state.x=0; state.y=0; state.zoom=1;
      get('zoom').value='100'; get('zoom-value').value='100%';
      get('empty').hidden=true; get('crop-tip').hidden=false; get('crop').disabled=false; canvas.hidden=false;
      draw(); renderSoon(); message('');
    } catch (err) {
      if (ticket === incoming) message(err.message === 'large' ? '더 작은 해상도의 사진을 골라주세요.' : '이 사진을 열 수 없어요. JPG나 PNG로 바꿔 다시 열어주세요.');
    } finally {
      URL.revokeObjectURL(url);
      if (ticket === incoming) { pendingUrl=null; state.loading=false; syncSave(); }
    }
  }
  input.addEventListener('change', () => { const file=input.files[0]; input.value=''; pick(file); });
  ['empty','file-control'].forEach(id => get(id).addEventListener('click',() => input.click()));
  document.addEventListener('dragover', event => {
    if (![...event.dataTransfer.types].includes('Files')) return;
    event.preventDefault(); stage.classList.toggle('is-over',stage.contains(event.target));
  });
  document.addEventListener('dragleave', event => { if (!stage.contains(event.relatedTarget)) stage.classList.remove('is-over'); });
  document.addEventListener('drop', event => {
    if (![...event.dataTransfer.types].includes('Files')) return;
    event.preventDefault(); stage.classList.remove('is-over');
    pick(event.dataTransfer.files[0]);
  });
  fields.forEach(el => el.addEventListener('input',renderSoon));
  ['title-font','body-font','divider','location-pin'].forEach(id => get(id).addEventListener('change',renderSoon));
  const arrangement=['text-y','line-gap'];
  function updateArrangement() {
    for (const id of arrangement) {
      const control=get(id), value=Number(control.value);
      const direction=id==='text-y' ? (value<0 ? '위' : '아래') : (value<0 ? '좁게' : '넓게');
      const label=value===0 ? '기본' : direction+' '+Math.abs(value)+' px';
      get(id+'-value').value=label; control.setAttribute('aria-valuetext',label);
    }
    draw();
  }
  arrangement.forEach(id=>get(id).addEventListener('input',updateArrangement));
  get('reset-arrange').addEventListener('click',()=>{
    arrangement.forEach(id=>{get(id).value='0';});
    get('location-pin').checked=false;
    updateArrangement();
  });
  document.querySelectorAll('input[name=ratio]').forEach(el => el.addEventListener('change',ratio));
  get('zoom').addEventListener('input', event => {
    state.zoom=Number(event.target.value)/100; get('zoom-value').value=event.target.value+'%'; draw();
  });
  get('reset').addEventListener('click', () => {
    state.x=0; state.y=0; state.zoom=1; get('zoom').value='100'; get('zoom-value').value='100%'; draw();
  });
  canvas.addEventListener('pointerdown', event => {
    if (!state.photo || event.button !== 0 || drag) return;
    drag={ id:event.pointerId, x:event.clientX, y:event.clientY, sx:state.x, sy:state.y };
    canvas.setPointerCapture(event.pointerId); canvas.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || event.pointerId!==drag.id) return;
    const box=photoBox(), r=canvas.getBoundingClientRect();
    if (box.dx>0) state.x=clamp(drag.sx+(event.clientX-drag.x)*canvas.width/r.width/box.dx,-1,1);
    if (box.dy>0) state.y=clamp(drag.sy+(event.clientY-drag.y)*canvas.height/r.height/box.dy,-1,1);
    draw();
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(name => canvas.addEventListener(name,event => {
    if (drag?.id===event.pointerId) { drag=null; canvas.classList.remove('is-dragging'); }
  }));
  canvas.addEventListener('keydown',event => {
    const offset = { ArrowLeft:[-.08,0], ArrowRight:[.08,0], ArrowUp:[0,-.08], ArrowDown:[0,.08] }[event.key];
    if (!offset || !state.photo) return;
    event.preventDefault();
    state.x=clamp(state.x+offset[0],-1,1);state.y=clamp(state.y+offset[1],-1,1);draw();
  });
  save.addEventListener('click',async () => {
    if (save.disabled) return;
    state.saving=true; syncSave();
    try {
      await loadFonts();
      if (state.loading) { message('사진을 연 뒤 다시 저장해 주세요.'); return; }
      draw();
      const basename=(get('headline').value.trim() || state.source || '썸네일').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,75);
      const size=canvas.height === 1080 ? '1080x1080' : '1080x1350';
      const blob=await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
      if (!blob) throw Error('encode');
      const url=URL.createObjectURL(blob), link=document.createElement('a');
      link.href=url;link.download=basename+'-'+size+'.png';
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      message('PNG로 저장했어요.');
    } catch { message('PNG를 저장하지 못했어요. 다시 시도해 주세요.'); }
    finally { state.saving=false; syncSave(); }
  });
  ratio();
})();
