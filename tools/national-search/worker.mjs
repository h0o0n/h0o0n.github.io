// Public, read-only search endpoint. The data.go.kr key never leaves this Worker.
const API="https://apis.data.go.kr/1741000/general_restaurants/info";
const SIZE=40, MAX_PAGE=25, KST=9*3600000, DAY=86400000;
const aliases=new Map(Object.entries({
  서울:"서울특별시",부산:"부산광역시",대구:"대구광역시",인천:"인천광역시",
  광주:"광주광역시",대전:"대전광역시",울산:"울산광역시",세종:"세종특별자치시",
  경기:"경기도",강원:"강원특별자치도",충북:"충청북도",충남:"충청남도",전북:"전북특별자치도",
  전남:"전라남도",경북:"경상북도",경남:"경상남도",제주:"제주특별자치도"
}));
const date=ms=>new Date(ms).toISOString().slice(0,10);
const tidy=s=>s.normalize("NFC").trim().replace(/\s+/gu," ");
const validTerm=s=>s.length<=70 && /[\p{L}\p{N}]/u.test(s) && /^[\p{L}\p{N}\p{M} .()·&'+-]+$/u.test(s);
function params(url){
  const p=url.searchParams;
  for(const k of p.keys()) if(!["region","q","period","page"].includes(k)||p.getAll(k).length!==1)return null;
  const region=tidy(p.get("region")||""), q=tidy(p.get("q")||"");
  const period=p.get("period")||"recent", pageText=p.get("page")||"1";
  if ((!region&&!q)||(region&&(region.length<2||!validTerm(region)))||
      (q&&(q.length<2||!validTerm(q)))||!["recent","all"].includes(period)||
      !/^[1-9][0-9]?$/.test(pageText)||Number(pageText)>MAX_PAGE)return null;
  const [first,...rest]=region.split(" ");
  return {region:[aliases.get(first)||first,...rest].join(" "),q,period,page:Number(pageText)};
}
function unpack(raw){
  if (!raw || typeof raw!=="object") throw Error("shape");
  if(raw.response){
    const {header,body}=raw.response;
    if(!["0","00"].includes(String(header?.resultCode))||!body) throw Error("provider");
    const items=body.items && !Array.isArray(body.items) && typeof body.items==="object" && "item" in body.items ? body.items.item : body.items;
    return {total:Number(body.totalCount),items};
  }
  return {total:Number(raw.totalCount),items:raw.data};
}
function response(body, status, origin, cacheAge=0){
  const headers={
    "Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff",
    "Cache-Control":cacheAge?"public, max-age="+cacheAge:"no-store","Vary":"Origin"
  };
  if(origin) headers["Access-Control-Allow-Origin"]=origin;
  if(status===429) headers["Retry-After"]="60";
  return new Response(JSON.stringify(body),{status,headers});
}
async function source(p,key,now){
  const url=new URL(API);
  const args={"serviceKey":key,"returnType":"json","numOfRows":SIZE,"pageNo":p.page,"cond[SALS_STTS_CD::EQ]":"01"};
  if(p.region)args["cond[ROAD_NM_ADDR::LIKE]"]=p.region;
  if(p.q)args["cond[BPLC_NM::LIKE]"]=p.q;
  if(p.period==="recent"){
    args["cond[LCPMT_YMD::GTE]"]=date(now+KST-29*DAY).replaceAll("-","");
    args["cond[LCPMT_YMD::LT]"]=date(now+KST+DAY).replaceAll("-","");
  }
  url.search=new URLSearchParams(args).toString();
  const res=await fetch(url,{signal:AbortSignal.timeout(9000),redirect:"error",headers:{Accept:"application/json"}});
  if(!res.ok)throw Error("http");
  const data=unpack(await res.json());
  if(!Number.isSafeInteger(data.total)||data.total<0)throw Error("count");
  const rows=Array.isArray(data.items)?data.items:data.items&&typeof data.items==="object"?[data.items]:
    data.total<=(p.page-1)*SIZE?[]:null;
  if(!rows||rows.length>SIZE)throw Error("rows");
  const records=rows.flatMap(row=>{
    if(!row||String(row.SALS_STTS_CD).padStart(2,"0")!=="01")return [];
    const name=String(row.BPLC_NM||"").trim(), address=String(row.ROAD_NM_ADDR||"").trim();
    let permitDate=String(row.LCPMT_YMD||"").trim();
    if(/^\d{8}$/.test(permitDate)) permitDate=permitDate.slice(0,4)+"-"+permitDate.slice(4,6)+"-"+permitDate.slice(6);
    if(!name||!address||!/^\d{4}-\d{2}-\d{2}$/.test(permitDate))return [];
    return [{name:name.slice(0,160),address:address.slice(0,260),permitDate}];
  });
  return {places:records,page:p.page,total:data.total,hasMore:p.page<MAX_PAGE&&data.total>p.page*SIZE,
    narrowed:p.page===MAX_PAGE&&data.total>p.page*SIZE};
}
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url), origin=request.headers.get("Origin");
    if(url.pathname!=="/restaurants")return response({error:"not_found"},404,null);
    if(origin!==env.SITE_ORIGIN)return response({error:"origin"},403,null);
    if(request.method!=="GET")return response({error:"method"},405,origin);
    if(url.search.length>1600)return response({error:"invalid_search"},400,origin);
    const p=params(url);
    if(!p)return response({error:"invalid_search"},400,origin);
    const key=env.DATA_GO_KR_KEY;
    if(!key||!env.SEARCH_RATE||!env.SEARCH_BUDGET)return response({error:"unconfigured"},503,origin);
    try {
      const ip=request.headers.get("CF-Connecting-IP")||"unknown";
      if(!(await env.SEARCH_RATE.limit({key:ip})).success)return response({error:"rate_limit"},429,origin);
      const now=Date.now();
      const cacheUrl=new URL("/lookup-cache",url.origin);
      cacheUrl.search=new URLSearchParams({...p,day:date(now+KST)}).toString();
      const cache=caches.default;
      const cacheKey=new Request(cacheUrl);
      const hit=await cache.match(cacheKey);
      if(hit)return hit;
      const budget=env.SEARCH_BUDGET.getByName("new-table-public-quota");
      const permit=await budget.fetch(new Request("https://budget.internal/take",{method:"POST"}));
      if(!permit.ok)return response({error:permit.status===429?"daily_limit":"unavailable"},permit.status===429?429:503,origin);
      const payload=await source(p,key,now);
      const result=response(payload,200,origin,600);
      ctx.waitUntil(cache.put(cacheKey,result.clone()).catch(()=>{}));
      return result;
    }catch{return response({error:"source_unavailable"},502,origin);}
  }
};
export class SearchBudget {
  constructor(state,env){
    this.env=env;this.sql=state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY CHECK(id=1), day TEXT NOT NULL, calls INTEGER NOT NULL)");
  }
  async fetch(request){
    if(request.method!=="POST"||new URL(request.url).pathname!=="/take")return new Response(null,{status:404});
    const dateKey=date(Date.now()+KST);
    const raw=Number(this.env.UPSTREAM_DAILY_LIMIT||150);
    const limit=Number.isInteger(raw)&&raw>=1&&raw<=800?raw:150;
    const rows=this.sql.exec("INSERT INTO usage(id,day,calls) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET day=excluded.day,calls=CASE WHEN usage.day=excluded.day THEN usage.calls+1 ELSE 1 END WHERE usage.day<>excluded.day OR usage.calls<? RETURNING calls",dateKey,limit).toArray();
    return new Response(null,{status:rows.length?204:429});
  }
}
