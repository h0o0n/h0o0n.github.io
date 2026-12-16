(() => {
  "use strict";
  const find=id=>document.getElementById(id), app=find("nt-national");
  if(!app)return;
  const form=find("nt-national-form"), status=find("nt-national-status");
  const list=find("nt-national-results"), more=find("nt-national-more");
  const province=form.elements.province,district=form.elements.district,period=form.elements.period;
  const submit=form.querySelector('button[type="submit"]');
  const DAY=86400000, KST=9*3600000, SIZE=40, stored=new Map();
  let catalogue=null, loading=null, controller=null, request=0, matches=[], candidates=[], size=0;
  let category="", summary="";
  const categories=window.newTableCategories;
  const categoryFilter=categories?.filter(find("nt-national-categories"), value=>{
    category=value;
    showResults();
  });
  const url=new URL(app.dataset.index,document.baseURI);
  function set(node,value,label){
    const option=new Option(label,value);node.add(option);
  }
  function add(parent,tag,text,className){
    const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;
    parent.append(node);return node;
  }
  async function load(address,signal){
    const r=await fetch(address,{signal,cache:"no-cache",credentials:"omit"});
    if(!r.ok)throw Error();
    return r.json();
  }
  function open(){
    if(catalogue||loading)return;
    status.textContent="지역 데이터를 불러오는 중…";
    loading=load(url,AbortSignal.timeout(9000)).then(value=>{
      if(![1,2].includes(value.version)||!Array.isArray(value.provinces)||!Number.isInteger(value.window)||
         value.window<0||value.window>30||!/^\d{4}-\d{2}-\d{2}$/.test(value.updatedAt))throw Error();
      catalogue=value;
      for(const p of value.provinces) if(Array.isArray(p.districts)&&p.districts.length) set(province,p.key,p.label);
      province.disabled=false;
      period.options[1].disabled=value.window>0;
      if(value.window)period.options[0].textContent="최근 "+value.window+"일";
      status.textContent=value.updatedAt+" 갱신 · "+(value.window?"최근 "+value.window+"일 데이터":"전체 기간 데이터");
    }).catch(()=>{ status.textContent="전국 데이터가 아직 준비되지 않았어요. 기존 분당 검색은 이용할 수 있어요."; })
    .finally(()=>{loading=null;});
  }
  province.addEventListener("change",()=>{
    const current=catalogue?.provinces.find(p=>p.key===province.value);
    district.replaceChildren(new Option("시·군·구 선택",""));
    if(current)for(const d of current.districts)if(/^[0-9a-f]{18}$/.test(d.id))set(district,d.id,d.label);
    if(current?.districts.length===1)district.selectedIndex=1;
    district.disabled=!current;
    submit.disabled=!district.value;
  });
  district.addEventListener("change",()=>{submit.disabled=!district.value;});
  const norm=s=>s.normalize("NFC").toLowerCase().replace(/\s+/gu,"");
  function append(place){
    const [name,address,permit,type]=place,item=add(list,"li","","nt-national-card");
    const title=add(item,"div","","nt-national-name");
    add(title,"strong",name);categories?.badge(title,type);
    add(item,"p",address);add(item,"small","인허가일 "+permit);
    const a=add(item,"a","지도 ↗","nt-map");a.href="https://map.naver.com/p/search/"+encodeURIComponent(name);
    a.target="_blank";a.rel="noopener noreferrer";a.setAttribute("aria-label",name+" 네이버 지도에서 검색 (새 탭)");
  }
  function next(){
    for(const row of matches.slice(size,size+SIZE))append(row);
    size+=SIZE;
    more.hidden=size>=matches.length;
  }
  function showResults() {
    if(categoryFilter) category=categoryFilter.update(candidates.map(row=>row[3]),category);
    matches=category&&categories ? candidates.filter(row=>categories.label(row[3])===category) : candidates;
    list.replaceChildren();size=0;next();
    status.textContent=(matches.length?matches.length.toLocaleString("ko-KR")+"곳":"검색 결과 없음")+summary;
  }
  more.addEventListener("click",next);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const loc=catalogue?.provinces.find(row=>row.key===province.value)?.districts.find(row=>row.id===district.value);
    if(!loc||!/^[0-9a-f]{18}$/.test(loc.id))return;
    const keyword=norm(form.elements.q.value.trim()), all=period.value==="all"&&!catalogue.window;
    controller?.abort();controller=new AbortController();
    const signal=controller.signal, seq=++request; const timer=setTimeout(()=>{if(seq===request)controller.abort();},12000);
    status.textContent="검색 중…";more.hidden=true;
    category="";categoryFilter?.update([]);
    try {
      let data=stored.get(loc.id);
      if(!data){
        data=await load(new URL(loc.id+".json",url),signal);
        if(!Array.isArray(data))throw Error();
        stored.set(loc.id,data);
        if(stored.size>5)stored.delete(stored.keys().next().value);
      }
      if(seq!==request||signal.aborted)return;
      const earliest=new Date(Date.now()+KST-(catalogue.window||30)*DAY+DAY).toISOString().slice(0,10);
      candidates=data.filter(row=>Array.isArray(row)&&[3,4].includes(row.length)&&row.every(x=>typeof x==="string")&&
        (all||row[2]>=earliest)&&(!keyword||norm(row[0]).includes(keyword)));
      summary=" · "+(all?"전체 기간":"최근 "+(catalogue.window||30)+"일")+" · "+catalogue.updatedAt+" 갱신";
      showResults();
    }catch{
      if(seq===request)status.textContent="이 지역 데이터를 불러오지 못했어요. 잠시 뒤 다시 검색해 주세요.";
    }finally{clearTimeout(timer);}
  });
  window.newTableNational={open};
})();