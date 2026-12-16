"""Build national, district-sized indexes from public permit data at deploy time."""
import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import re
import shutil
import tempfile
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote, urlencode
from urllib.request import Request, urlopen

from os import environ
from importlib.util import spec_from_file_location, module_from_spec

ref = spec_from_file_location("bundang", Path(__file__).with_name("collect-new-table.py"))
existing = module_from_spec(ref)
ref.loader.exec_module(existing)
PRIMARY = "https://file.localdata.go.kr/file/download/general_restaurants/info"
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
# LOCALDATA's provincial organization codes; use the provider's public CSV filter.
REGIONAL_CODES = dict(zip(PROVINCES, (
    "6110000", "6260000", "6270000", "6280000", "6290000", "6300000",
    "6310000", "5690000", "6410000", "6530000", "6430000", "6440000",
    "6540000", "6460000", "6470000", "6480000", "6500000",
)))
# Conservative floor for each province, to reject an office-only or truncated export.
MIN_DISTRICTS = dict(zip(PROVINCES, (25, 16, 9, 10, 5, 5, 5, 1, 30, 17, 10, 14, 13, 21, 20, 17, 2)))
DISTRICT = re.compile(r"[가-힣]{1,16}(시|군|구)$")
ALIASES = {
    "name": ("BPLC_NM","사업장명","업소명"),
    "status": ("SALS_STTS_CD","영업상태구분코드","영업상태코드","영업상태명"),
    "address": ("ROAD_NM_ADDR","도로명주소","도로명전체주소","사업장도로명주소"),
    "land_address": ("LOTNO_ADDR","LCTN_ADDR","지번주소","소재지전체주소","소재지주소","사업장소재지"),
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
    if not place:
        address = val("land_address")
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
    with io.TextIOWrapper(raw, encoding=charset, errors="strict", newline="") as text:
        reader = csv.reader(text)
        head = [x.strip().lstrip("\ufeff") for x in next(reader, ())]
        try:
            cols = {key: next(head.index(x) for x in ALIASES[key] if x in head)
                    for key in ("name", "status", "date")}
        except StopIteration:
            raise ValueError("unexpected permit CSV schema") from None
        for key in ("address", "land_address", "category", "secondary_category"):
            cols[key] = next((head.index(x) for x in ALIASES[key] if x in head), None)
        if cols["address"] is None and cols["land_address"] is None:
            raise ValueError("permit CSV has no public business address")
        for row in reader:
            value = fields(row,cols)
            if value:
                place, item = value
                add_record(groups,place,item)


def download(url, path, max_bytes=2_200_000_000, seconds=330):
    req = Request(url,headers={
        "Accept":"text/csv, application/zip, application/octet-stream",
        "User-Agent":"Mozilla/5.0",
        "Referer":"https://file.localdata.go.kr/file/general_restaurants/info",
    })
    started = time.monotonic()
    with urlopen(req,timeout=20) as result, path.open("wb") as out:
        declared = result.headers.get("Content-Length")
        if declared is not None and int(declared) > max_bytes:
            raise ValueError("declared archive exceeds size limit")
        size = 0
        for chunk in iter(lambda: result.read(1024*1024),b""):
            size += len(chunk)
            if size > max_bytes or time.monotonic()-started > seconds:
                raise ValueError("bulk archive exceeded download limits")
            out.write(chunk)
    if size < 1024 or (declared is not None and size != int(declared)):
        raise ValueError("incomplete or unexpectedly small archive")


def from_file(target):
    grouped = {}
    if zipfile.is_zipfile(target):
        with zipfile.ZipFile(target) as z:
            files = [member for member in z.infolist() if member.filename.lower().endswith(".csv")]
            if not files or sum(member.file_size for member in files) > 2_600_000_000:
                raise ValueError("unexpected archive")
            for member in files:
                with z.open(member) as raw:
                    csv_rows(io.BufferedReader(raw),grouped)
    else:
        with target.open("rb") as raw:
            csv_rows(raw,grouped)
    return grouped


def require_full(groups):
    counts = {key: sum(1 for province, _ in groups if province == key) for key in PROVINCES}
    if any(counts[key] < floor for key, floor in MIN_DISTRICTS.items()) or \
            sum(len(rows) for rows in groups.values()) < 300_000:
        raise ValueError("bulk data does not pass nationwide coverage checks")
    return groups


def from_bulk(source, target):
    download(source, target)
    return require_full(from_file(target))


def regional_archive(path):
    def get(province, code):
        target = path / (code + ".csv")
        try:
            url = PRIMARY + "?" + urlencode({"orgCode": code})
            download(url, target, max_bytes=230_000_000, seconds=85)
            result = from_file(target)
            if len(result) < MIN_DISTRICTS[province] or any(p != province for p, _ in result):
                raise ValueError("regional file does not cover the requested province")
            return result
        finally:
            target.unlink(missing_ok=True)

    merged, missing = {}, []
    with ThreadPoolExecutor(max_workers=5) as pool:
        futures = {key: pool.submit(get, key, code) for key, code in REGIONAL_CODES.items()}
        for key, job in futures.items():
            try:
                merged.update(job.result())
            except (OSError, ValueError, csv.Error, zipfile.BadZipFile) as error:
                print(f"National regional CSV unavailable: {key} ({type(error).__name__}).", flush=True)
                missing.append(key)
    if missing:
        raise ValueError("one or more provincial files were unavailable")
    return require_full(merged)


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


def save(dir_,groups,window,source=None):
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
    if source:
        meta["source"] = source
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
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument("--bulk-file", type=Path, help="validate a downloaded official nationwide CSV or CSV ZIP")
    inputs.add_argument("--verify-bulk", action="store_true", help="check official downloads without publishing or using an API key")
    args = parser.parse_args()
    current=index(CACHE)
    force = args.bulk_file or args.verify_bulk or environ.get("NEW_TABLE_FORCE_NATIONAL") == "true"
    if (not force and current and current["updatedAt"] == DATE.isoformat()
            and current["version"] == INDEX_VERSION and current.get("source")):
        shutil.copytree(CACHE,OUTPUT,dirs_exist_ok=True)
        print("National permits: reused today's index.")
        return
    with tempfile.TemporaryDirectory(dir=".") as tmp:
        path=Path(tmp)
        grouped, window, source = None, 0, None
        if args.bulk_file:
            grouped = require_full(from_file(args.bulk_file))
            source = "national_csv"
        else:
            try:
                grouped = from_bulk(PRIMARY, path/"source")
                source = "national_csv"
            except (OSError, ValueError, csv.Error, zipfile.BadZipFile) as error:
                print(f"National permits bulk unavailable ({type(error).__name__}).", flush=True)
            if grouped is None:
                try:
                    grouped = regional_archive(path)
                    source = "regional_csv"
                except ValueError:
                    print("National permits regional CSVs did not pass full-coverage validation.", flush=True)
        if args.verify_bulk:
            if not grouped:
                parser.exit(1, "No verified nationwide bulk dataset.\n")
            result = save(path/"verified", grouped, 0, source)
            print(f"Verified {result['total']:,} operating restaurants in {sum(len(p['districts']) for p in result['provinces'])} districts.")
            return
        if grouped is None and (not current or (current.get("window", 0) > 0
                and current.get("updatedAt") != DATE.isoformat())):
            try:
                grouped,window=recent_from_api(environ.get("NEW_TABLE_DATA_GO_KR_KEY","").strip())
                source = "recent_api"
            except Exception as e:
                print(f"::warning::National recent refresh unavailable ({type(e).__name__}).",flush=True)
        if grouped:
            try:
                product = path/"published"
                result = save(product,grouped,window,source)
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
