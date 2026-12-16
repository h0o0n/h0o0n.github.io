"""Build national, district-sized indexes from public permit data at deploy time."""
import csv
import datetime as dt
import hashlib
import io
import json
import re
import shutil
import sys
import tempfile
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote
from urllib.request import Request, urlopen

from os import environ
from importlib.util import spec_from_file_location, module_from_spec

ref = spec_from_file_location("bundang", Path(__file__).with_name("collect-new-table.py"))
existing = module_from_spec(ref)
ref.loader.exec_module(existing)
PRIMARY = "https://file.localdata.go.kr/file/download/general_restaurants/info"
BACKUP = "https://www.localdata.go.kr/datafile/each/07_24_04_P_CSV.zip"
OUTPUT = Path("_site/assets/new-table/nationwide")
CACHE = Path(".new-table-nationwide-cache")
DATE = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
INDEX_VERSION = 2
NATIONAL_LIMIT = 180_000_000
PROVINCES = dict(zip(
    "서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주".split(),
    "서울특별시 부산광역시 대구광역시 인천광역시 광주광역시 대전광역시 울산광역시 세종특별자치시 경기도 강원특별자치도 충청북도 충청남도 전북특별자치도 전라남도 경상북도 경상남도 제주특별자치도".split(),
))
PREFIX = {abbr: abbr for abbr in PROVINCES}
PREFIX.update({full: abbr for abbr, full in PROVINCES.items()})
PREFIX.update({"강원도":"강원","전라북도":"전북","제주도":"제주","세종시":"세종","서울시":"서울","부산시":"부산","인천시":"인천","대구시":"대구","대전시":"대전","울산시":"울산"})
DISTRICT = re.compile(r"[가-힣]{1,16}(시|군|구)$")
ALIASES = {
    "name": ("BPLC_NM","사업장명","업소명"),
    "status": ("SALS_STTS_CD","영업상태구분코드","영업상태코드","영업상태명"),
    "address": ("ROAD_NM_ADDR","도로명주소","도로명전체주소","사업장도로명주소"),
    "date": ("LCPMT_YMD","인허가일자","인허가일"),
    "category": ("BZSTAT_SE_NM","업태구분명"),
    "secondary_category": ("SNTTN_BZSTAT_NM","위생업태명"),
}


def area(address):
    parts = address.split()
    if not parts or parts[0] not in PREFIX:
        return None
    province = PREFIX[parts[0]]
    if province == "세종":
        return province, "세종 전체"
    if len(parts) < 2 or not DISTRICT.fullmatch(parts[1]):
        return None
    label = parts[1]
    if label.endswith("시") and len(parts) > 2 and DISTRICT.fullmatch(parts[2]) and parts[2].endswith("구"):
        label += " " + parts[2]
    return province, label


def fields(row, cols):
    def val(key):
        i = cols.get(key)
        return row[i].strip() if i is not None and i < len(row) else ""
    if val("status") not in ("1","01","영업","영업/정상","정상"):
        return None
    name, address, raw = val("name"), val("address"), val("date")
    place = area(address)
    if not name or not place or len(name) > 160 or len(address) > 260:
        return None
    if re.fullmatch(r"[0-9]{8}",raw):
        raw = raw[:4]+"-"+raw[4:6]+"-"+raw[6:]
    try:
        permit = dt.date.fromisoformat(raw)
    except ValueError:
        return None
    if permit.year < 1900 or permit > DATE:
        return None
    category = existing.permit_category(val("category")) or existing.permit_category(val("secondary_category"))
    return place, (name,address,permit.isoformat(),category)


def add_record(groups, place, row):
    bucket = groups.setdefault(place,{})
    key = row[:3]
    if key not in bucket or row[3]:
        bucket[key] = row


def csv_rows(raw, groups):
    peek = raw.peek(4096)
    try:
        peek.split(b"\n",1)[0].decode("utf-8-sig")
        charset = "utf-8-sig"
    except UnicodeDecodeError:
        charset = "cp949"
    text = io.TextIOWrapper(raw, encoding=charset, errors="replace", newline="")
    reader = csv.reader(text)
    head = [x.strip().lstrip("\ufeff") for x in next(reader)]
    try:
        cols = {key: next(head.index(x) for x in ALIASES[key] if x in head)
                for key in ("name", "status", "address", "date")}
    except StopIteration:
        raise ValueError("unexpected permit CSV schema") from None
    for key in ("category", "secondary_category"):
        cols[key] = next((head.index(x) for x in ALIASES[key] if x in head), None)
    for row in reader:
        value = fields(row,cols)
        if value:
            place, item = value
            add_record(groups,place,item)


def download(url,path):
    req = Request(url,headers={
        "Accept":"text/csv, application/zip, application/octet-stream",
        "User-Agent":"Mozilla/5.0",
        "Referer":"https://file.localdata.go.kr/file/general_restaurants/info",
    })
    started = time.monotonic()
    with urlopen(req,timeout=20) as result, path.open("wb") as out:
        size = 0
        for chunk in iter(lambda: result.read(1024*1024),b""):
            size += len(chunk)
            if size > 850_000_000 or time.monotonic()-started > 215:
                raise ValueError("bulk archive exceeded download limits")
            out.write(chunk)
    if size < 1_000_000:
        raise ValueError("bulk file unexpectedly small")


def from_bulk(source,target):
    download(source,target)
    grouped = {}
    if zipfile.is_zipfile(target):
        with zipfile.ZipFile(target) as z:
            files = [member for member in z.infolist() if member.filename.lower().endswith(".csv")]
            if not files or sum(member.file_size for member in files) > 1_700_000_000:
                raise ValueError("unexpected archive")
            for member in files:
                with z.open(member) as raw:
                    csv_rows(io.BufferedReader(raw),grouped)
    else:
        with target.open("rb") as raw:
            csv_rows(raw,grouped)
    total = sum(len(rows) for rows in grouped.values())
    if len({p for p,_ in grouped}) != len(PROVINCES) or total < 300_000 or len(grouped)<180:
        raise ValueError("bulk data does not cover the country")
    return grouped


def recent_from_api(key):
    if not key:
        raise ValueError("API not configured")
    for days in (30,14,7):
        start = DATE - dt.timedelta(days=days-1)
        query = {
            "serviceKey":unquote(key), "returnType":"json","numOfRows":100,
            "cond[SALS_STTS_CD::EQ]":"01",
            "cond[LCPMT_YMD::GTE]":start.strftime("%Y%m%d"),
            "cond[LCPMT_YMD::LT]":(DATE+dt.timedelta(days=1)).strftime("%Y%m%d"),
        }
        total, first = existing.fetch_page({**query,"pageNo":1})
        n = max(1,(total+99)//100)
        if not total or n>90:
            continue
        grouped, hashes = {},set()
        def add(index,count,items):
            if count != total or len(items) != min(100,total-(index-1)*100):
                raise ValueError("national listing changed while paging")
            h = hashlib.sha256(json.dumps(items,sort_keys=True).encode()).digest()
            if h in hashes:
                raise ValueError("duplicate page")
            hashes.add(h)
            for item in items:
                val = fields([str(item.get(v) or "") for v in ("BPLC_NM","SALS_STTS_CD","ROAD_NM_ADDR","LCPMT_YMD","BZSTAT_SE_NM","SNTTN_BZSTAT_NM")],
                             dict(name=0,status=1,address=2,date=3,category=4,secondary_category=5))
                if val:
                    loc,row = val
                    if start.isoformat() <= row[2] <= DATE.isoformat():
                        add_record(grouped,loc,row)
        add(1,total,first)
        deadline = time.monotonic()+220
        with ThreadPoolExecutor(max_workers=4) as pool:
            for offset in range(2,n+1,4):
                if time.monotonic()>deadline:
                    raise ValueError("API refresh timed out")
                batch = range(offset,min(n+1,offset+4))
                for p,f in [(p,pool.submit(existing.fetch_page,{**query,"pageNo":p})) for p in batch]:
                    add(p,*f.result())
        if len({p for p,_ in grouped}) >= 15:
            return grouped, days
    raise ValueError("recent data did not pass coverage checks")


def save(dir_,groups,window):
    dir_.mkdir()
    by_province={}
    size=0
    count=0
    iso=DATE.isoformat()
    for (abbr,label), rows in sorted(groups.items()):
        key = hashlib.sha256((abbr+" "+label+" "+iso+" "+str(INDEX_VERSION)+" "+str(window)).encode()).hexdigest()[:18]
        data = sorted(rows.values(),key=lambda r:(r[2],r[0],r[1]),reverse=True)
        payload=json.dumps(data,ensure_ascii=False,separators=(",",":"))
        size+=len(payload.encode())
        count+=len(data)
        if size>NATIONAL_LIMIT:
            raise ValueError("national site-size budget exceeded")
        (dir_/(key+".json")).write_text(payload,encoding="utf-8")
        by_province.setdefault(abbr,[]).append(dict(label=label,id=key,count=len(data)))
    provinces = [dict(key=key,label=PROVINCES[key],districts=by_province.get(key,[])) for key in PROVINCES]
    meta = dict(version=INDEX_VERSION,updatedAt=iso,window=window,total=count,provinces=provinces)
    (dir_/"index.json").write_text(json.dumps(meta,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    return meta


def index(path):
    try:
        value = json.loads((path/"index.json").read_text(encoding="utf-8"))
        if value.get("version") not in (1, INDEX_VERSION) or not value.get("total"):
            return None
        return value
    except (OSError,ValueError):
        return None


def main():
    current=index(CACHE)
    if current and current["updatedAt"]==DATE.isoformat() and current["version"]==INDEX_VERSION:
        shutil.copytree(CACHE,OUTPUT,dirs_exist_ok=True)
        print("National permits: reused today's index.")
        return
    with tempfile.TemporaryDirectory(dir=".") as tmp:
        path=Path(tmp)
        grouped,window=None,0
        for src in (PRIMARY,BACKUP):
            try:
                grouped=from_bulk(src,path/"source")
                break
            except Exception as e:
                print(f"National permits bulk unavailable ({type(e).__name__}).",flush=True)
        if grouped is None and (not current or current.get("window",0)>0):
            try:
                grouped,window=recent_from_api(environ.get("NEW_TABLE_DATA_GO_KR_KEY","").strip())
            except Exception as e:
                print(f"::warning::National recent refresh unavailable ({type(e).__name__}).",flush=True)
        if grouped:
            try:
                product = path/"published"
                result = save(product,grouped,window)
                shutil.rmtree(CACHE,ignore_errors=True)
                product.rename(CACHE)
                current=result
                print(f"National permits: {result['total']} operating restaurants; window={window or 'all'}.",flush=True)
            except Exception as e:
                print(f"::warning::National index was not replaced ({type(e).__name__}).",flush=True)
        if current:
            shutil.copytree(CACHE,OUTPUT,dirs_exist_ok=True)
        else:
            print("::warning::No verified national index; existing site remains available.",flush=True)


if __name__ == "__main__":
    main()
