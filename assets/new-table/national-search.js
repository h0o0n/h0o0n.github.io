(() => {
  "use strict";
  const app=document.getElementById("nt-national");
  if(!app)return;
  const form=document.getElementById("nt-national-form"), status=document.getElementById("nt-national-status");
  const list=document.getElementById("nt-national-results"), more=document.getElementById("nt-national-more");
  let endpoint;
  try { endpoint=new URL(app.dataset.endpoint); if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error(); }
  catch { form.hidden=true;status.textContent="전국 검색 연결을 확인 중이에요.";return; }
  let controller, terms, page=0, seen=new Set(), request=0;
  function add(parent,tag,text,className){
    const node=document.createElement(tag);
    node.textContent=text;
    if(className)node.className=className;
    parent.append(node);
    return node;
  }
  function append(place){
    if(!place||typeof place.name!=="string"||typeof place.address!=="string"||typeof place.permitDate!=="string")return;
    const id=JSON.stringify([place.name,place.address,place.permitDate]);
    if(seen.has(id))return;seen.add(id);
    const item=add(list,"li","","nt-national-card");
    add(item,"strong",place.name);
    add(item,"p",place.address);
    add(item,"small","인허가일 "+place.permitDate);
    const a=add(item,"a","지도 ↗","nt-map");
    a.href="https://map.naver.com/p/search/"+encodeURIComponent(place.name);
    a.target="_blank";a.rel="noopener noreferrer";
    a.setAttribute("aria-label",place.name+" 네이버 지도에서 검색 (새 탭)");
  }
  async function run(next){
    controller?.abort();
    controller=new AbortController();
    const signal=controller.signal, token=++request, timeout=setTimeout(()=>controller.abort(),12000);
    more.disabled=true;
    status.textContent=next===1?"검색 중…":"다음 결과를 불러오는 중…";
    const url=new URL(endpoint);
    url.search=new URLSearchParams({...terms,page:String(next)}).toString();
    try {
      const res=await fetch(url,{signal,credentials:"omit"});
      const data=await res.json();
      if(signal.aborted||token!==request)return;
      if(!res.ok){
        status.textContent=res.status===429?"조회가 잠시 제한됐어요. 나중에 다시 검색해 주세요.":
          res.status===400?"지역이나 가게 이름을 두 글자 이상 입력해 주세요.":"조회에 실패했어요. 잠시 후 다시 시도해 주세요.";
        return;
      }
      if(!Array.isArray(data.places)||data.page!==next||!Number.isSafeInteger(data.total))throw Error();
      for(const place of data.places)append(place);
      status.textContent=data.total===0?"검색 결과가 없어요.":("공공데이터 "+data.total.toLocaleString("ko-KR")+"건 · 표시 "+list.children.length+"곳"+(data.narrowed?" · 지역이나 이름을 더 좁혀 검색해 주세요.":""));
      page=next;more.hidden=!data.hasMore;
    } catch {
      if(token===request)status.textContent="공공데이터에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
    } finally {
      clearTimeout(timeout);
      if(token===request)more.disabled=false;
    }
  }
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const data=new FormData(form);
    const region=String(data.get("region")||"").trim(), q=String(data.get("q")||"").trim();
    if((!region&&!q)||(region&&region.length<2)||(q&&q.length<2)){
      status.textContent="지역이나 가게 이름을 두 글자 이상 입력해 주세요.";
      return;
    }
    terms={region,q,period:data.get("period")};page=0;seen=new Set();
    list.replaceChildren();more.hidden=true;
    run(1);
  });
  more.addEventListener("click",()=>{if(terms&&!more.disabled)run(page+1);});
})();