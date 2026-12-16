"""Generate only public, Bundang permit fields in the already-built Pages site."""
import datetime as dt
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import re
import time
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlencode
from urllib.request import Request, urlopen

API = "https://apis.data.go.kr/1741000"
SNAPSHOT = "https://h0o0n.github.io/assets/new-table/places.json"
OUT = Path("_site/assets/new-table/places.json")
ARCHIVE_URL = SNAPSHOT.replace("/places.json", "/all-places.json")
ARCHIVE_OUT = OUT.with_name("all-places.json")
REGION = re.compile(r"성남시\s+분당구(?:\s|$)")
SOURCE = "general_restaurants"
PAGE_SIZE = 100
MAX_ARCHIVE_PAGES = 300
MAX_ARCHIVE_SECONDS = 390
ARCHIVE_WORKERS = 4
SNAPSHOT_LIMIT = 20_000_000


class SourceError(ValueError):
    """Only fixed categories, HTTP status, or numeric provider codes are logged."""


def xml_payload(raw):
    if b"<!DOCTYPE" in raw.upper():
        raise SourceError("unexpected XML declaration")
    root = ET.fromstring(raw)
    def field(node, name):
        return node.findtext(f".//{{*}}{name}")
    code = field(root, "resultCode") or field(root, "returnReasonCode")
    error = field(root, "returnAuthMsg")
    if code not in (None, "00", "0"):
        raise SourceError(f"provider code {code}" if re.fullmatch(r"[0-9]{1,3}", code) else "provider error")
    if error:
        raise SourceError("provider error")
    body = root.find(".//{*}body")
    if body is None:
        raise SourceError("unrecognized XML schema")
    items = [{child.tag.split("}")[-1]: child.text for child in elem}
             for elem in body.findall(".//{*}items/{*}item")]
    return {"totalCount": field(body, "totalCount"), "data": items}


def download(url, limit, allow_xml=False):
    accept = "application/json, application/xml" if allow_xml else "application/json"
    try:
        with urlopen(Request(url, headers={"Accept": accept}), timeout=15) as response:
            raw = response.read(limit + 1)
    except HTTPError as error:
        if allow_xml:
            try:
                raw_error = error.read(10000)
                if raw_error.lstrip().startswith(b"<"):
                    xml_payload(raw_error)
            except SourceError as detail:
                if str(detail).startswith("provider code "):
                    raise SourceError(f"HTTP {error.code}, {detail}") from None
            except (OSError, ValueError, ET.ParseError):
                pass
        raise SourceError(f"HTTP {error.code}") from None
    except (TimeoutError, URLError, OSError):
        raise SourceError("network timeout or connection error") from None
    if len(raw) > limit:
        raise SourceError("response too large")
    try:
        return json.loads(raw)
    except (UnicodeError, json.JSONDecodeError):
        if allow_xml:
            try:
                return xml_payload(raw)
            except ET.ParseError:
                pass
        raise SourceError("unrecognized response encoding or format") from None


def unpack(payload):
    if not isinstance(payload, dict):
        raise ValueError("invalid response")
    if "response" in payload:
        response = payload["response"]
        if not isinstance(response, dict):
            raise ValueError("invalid response")
        code = str(response.get("header", {}).get("resultCode", ""))
        if code not in ("00", "0"):
            raise SourceError(f"provider code {code}" if re.fullmatch(r"[0-9]{1,3}", code) else "unexpected JSON header")
        body = response.get("body")
        if not isinstance(body, dict):
            raise ValueError("missing response body")
        items = body.get("items")
        if isinstance(items, dict):
            items = items.get("item")
        count = int(body["totalCount"])
    else:
        count = int(payload["totalCount"])
        items = payload["data"]
    if items in (None, "") and count == 0:
        items = []
    if isinstance(items, dict):
        items = [items]
    if count < 0 or not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
        raise ValueError("invalid results")
    return count, items


CATEGORY_VERSION = 1


def permit_category(value):
    if not isinstance(value, str):
        return ""
    text = " ".join(unicodedata.normalize("NFC", value).split())
    if (not re.fullmatch(r"[A-Za-z0-9가-힣 (),./&·-]{1,28}", text)
        or not re.search(r"[A-Za-z가-힣]", text)
        or text in {"NULL", "None", "일반음식점"}):
        return ""
    return text


def normalize(item, start, today):
    def val(field):
        return str(item.get(field) or "").strip()
    if val("SALS_STTS_CD").zfill(2) != "01":
        return None
    name = val("BPLC_NM")
    address = val("ROAD_NM_ADDR")
    if not name or not REGION.search(address):
        return None
    try:
        issued = dt.date.fromisoformat(val("LCPMT_YMD"))
    except ValueError:
        return None
    if (start is None or start <= issued) and issued <= today:
        result = dict(name=name, address=address, kind="restaurant", permitDate=issued.isoformat())
        category = permit_category(item.get("BZSTAT_SE_NM")) or permit_category(item.get("SNTTN_BZSTAT_NM"))
        if category:
            result["category"] = category
        return result
    return None


def fetch_page(query):
    for attempt in range(2):
        try:
            payload = download(f"{API}/{SOURCE}/info?{urlencode(query)}", 3_000_000, allow_xml=True)
            return unpack(payload)
        except SourceError as detail:
            if not attempt and (str(detail).startswith(("HTTP 429", "HTTP 5", "network timeout"))):
                time.sleep(2)
                continue
            raise
        except (ValueError, KeyError, TypeError, AttributeError):
            raise SourceError("unrecognized API response") from None


def collect(today, key, full=False):
    start = None if full else today - dt.timedelta(days=29)
    query = {
        "serviceKey": unquote(key), "numOfRows": PAGE_SIZE, "returnType": "json",
        "cond[SALS_STTS_CD::EQ]": "01", "cond[ROAD_NM_ADDR::LIKE]": "성남시 분당구",
    }
    if start is not None:
        query["cond[LCPMT_YMD::GTE]"] = start.strftime("%Y%m%d")
        query["cond[LCPMT_YMD::LT]"] = (today + dt.timedelta(days=1)).strftime("%Y%m%d")
    limit = MAX_ARCHIVE_PAGES if full else 20
    deadline = time.monotonic() + (MAX_ARCHIVE_SECONDS if full else 55)
    places, page_signatures = {}, set()
    expected_total, first_rows = fetch_page({**query, "pageNo": 1})
    count_pages = max(1, (expected_total + PAGE_SIZE - 1) // PAGE_SIZE)
    if count_pages > limit:
        raise SourceError("pagination total exceeded safety limit")
    if full:
        print(f"New Table archive: {count_pages} pages to collect.", flush=True)

    def accept(page, total, rows):
        if total != expected_total:
            raise SourceError("pagination total changed")
        if len(rows) != min(PAGE_SIZE, max(0, total - (page - 1) * PAGE_SIZE)):
            raise SourceError("incomplete results page")
        if rows:
            signature = hashlib.sha256(json.dumps(rows, sort_keys=True, ensure_ascii=False).encode()).digest()
            if signature in page_signatures:
                raise SourceError("duplicate upstream page")
            page_signatures.add(signature)
        for row in rows:
            place = normalize(row, start, today)
            if place:
                ident = (place["name"], place["address"], place["permitDate"])
                if ident not in places or place.get("category"):
                    places[ident] = place

    accept(1, expected_total, first_rows)
    width = ARCHIVE_WORKERS if full else 1
    with ThreadPoolExecutor(max_workers=width) as pool:
        for offset in range(2, count_pages + 1, width):
            if time.monotonic() > deadline:
                raise SourceError("refresh time limit reached")
            pages = range(offset, min(offset + width, count_pages + 1))
            jobs = [(page, pool.submit(fetch_page, {**query, "pageNo": page})) for page in pages]
            for page, job in jobs:
                accept(page, *job.result())
    if expected_total > 0 and not places:
        raise SourceError("no valid Bundang listings in nonempty response")
    ordered = sorted(places.values(), key=lambda p: (p["permitDate"], p["name"]), reverse=True)
    return dict(updatedAt=today.isoformat(), scope="all" if full else "recent", categoryVersion=CATEGORY_VERSION, places=ordered)


def write(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(path)


def read_snapshot(url, today, full=False):
    data = download(url, SNAPSHOT_LIMIT)
    if not isinstance(data, dict) or not isinstance(data.get("places"), list):
        raise ValueError("invalid snapshot")
    if full and data.get("scope") != "all":
        raise ValueError("not a complete-period snapshot")
    updated = dt.date.fromisoformat(data.get("updatedAt") or "")
    if updated > today:
        raise ValueError("future snapshot")
    places = []
    for place in data["places"]:
        if not isinstance(place, dict):
            raise ValueError("invalid saved listing")
        if place.get("kind") != "restaurant":
            continue
        name, address = place.get("name"), place.get("address")
        if not isinstance(name, str) or not name.strip() or not isinstance(address, str) or not REGION.search(address):
            raise ValueError("invalid saved listing")
        permit = dt.date.fromisoformat(place.get("permitDate") or "")
        if permit <= today:
            item = dict(name=name, address=address, kind="restaurant", permitDate=permit.isoformat())
            category = permit_category(place.get("category"))
            if category:
                item["category"] = category
            places.append(item)
    return dict(updatedAt=updated.isoformat(), scope="all" if full else "recent",
                categoryVersion=CATEGORY_VERSION if data.get("categoryVersion") == CATEGORY_VERSION else 0,
                places=places)


def as_recent(snapshot, today):
    start = today - dt.timedelta(days=29)
    return dict(updatedAt=snapshot["updatedAt"], scope="recent", categoryVersion=snapshot.get("categoryVersion",0),
                places=[p for p in snapshot["places"] if start <= dt.date.fromisoformat(p["permitDate"]) <= today])


def main():
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    key = os.environ.get("NEW_TABLE_DATA_GO_KR_KEY", "").strip()
    errors = (OSError, URLError, ValueError, KeyError, TypeError, AttributeError)
    try:
        archive = read_snapshot(ARCHIVE_URL, today, full=True)
    except errors:
        archive = None
    fresh_archive = None
    if archive and archive["updatedAt"] == today.isoformat() and archive.get("categoryVersion") == CATEGORY_VERSION:
        fresh_archive = archive
        print("New Table archive: reusing today's complete-period snapshot.")
    elif key:
        try:
            fresh_archive = collect(today, key, full=True)
        except SourceError as detail:
            print(f"::warning::New Table archive refresh failed ({detail}).")
        except errors:
            print("::warning::New Table archive refresh failed (collection error).")
    if fresh_archive:
        write(ARCHIVE_OUT, fresh_archive)
        recent = as_recent(fresh_archive, today)
        write(OUT, recent)
        print(f"New Table archive: {len(fresh_archive['places'])} all-period listings; {len(recent['places'])} recent.")
        return

    if archive:
        write(ARCHIVE_OUT, archive)
        print("New Table archive: retained the last complete-period snapshot.")
    if key:
        try:
            recent = collect(today, key)
            write(OUT, recent)
            print(f"New Table recent: {len(recent['places'])} listings.")
            return
        except SourceError as detail:
            print(f"::warning::New Table recent refresh failed ({detail}).")
        except errors:
            print("::warning::New Table recent refresh failed (collection error).")
    else:
        print("::notice::NEW_TABLE_DATA_GO_KR_KEY is not configured.")
    try:
        prior = read_snapshot(SNAPSHOT, today)
    except errors:
        prior = archive
    if prior:
        fallback = as_recent(prior, today)
        fallback["unavailableSources"] = ["restaurant"]
        write(OUT, fallback)
        print("New Table recent: retained the last published snapshot.")


if __name__ == "__main__":
    main()
