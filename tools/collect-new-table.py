"""Generate only public, Bundang permit fields in the already-built Pages site."""
import datetime as dt
import json
import os
import re
from pathlib import Path
from urllib.error import URLError
from urllib.parse import unquote, urlencode
from urllib.request import Request, urlopen

API = "https://apis.data.go.kr/1741000"
SNAPSHOT = "https://h0o0n.github.io/assets/new-table/places.json"
OUT = Path("_site/assets/new-table/places.json")
REGION = re.compile(r"성남시\s+분당구(?:\s|$)")
SOURCES = (("general_restaurants", "restaurant"), ("rest_cafes", "cafe"))
PAGE_SIZE = 100


def download(url, limit):
    with urlopen(Request(url, headers={"Accept": "application/json"}), timeout=12) as response:
        raw = response.read(limit + 1)
        if len(raw) > limit:
            raise ValueError("response too large")
        return json.loads(raw)


def unpack(payload):
    if not isinstance(payload, dict):
        raise ValueError("invalid response")
    if "response" in payload:
        response = payload["response"]
        if not isinstance(response, dict):
            raise ValueError("invalid response")
        code = str(response.get("header", {}).get("resultCode", ""))
        if code not in ("00", "0"):
            raise ValueError("upstream rejected request")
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


def normalize(item, kind, start, today):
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
    if start <= issued <= today:
        return dict(name=name, address=address, kind=kind, permitDate=issued.isoformat())
    return None


def collect(today, key):
    start = today - dt.timedelta(days=29)
    datearg = lambda day: day.strftime("%Y%m%d")
    places = {}
    for source, kind in SOURCES:
        for page in range(1, 21):
            query = urlencode({
                "serviceKey": unquote(key),
                "pageNo": page,
                "numOfRows": PAGE_SIZE,
                "returnType": "json",
                "cond[LCPMT_YMD::GTE]": datearg(start),
                "cond[LCPMT_YMD::LT]": datearg(today + dt.timedelta(days=1)),
                "cond[SALS_STTS_CD::EQ]": "01",
                "cond[ROAD_NM_ADDR::LIKE]": "성남시 분당구",
            })
            total, rows = unpack(download(f"{API}/{source}/info?{query}", 3_000_000))
            if not rows and total > (page - 1) * PAGE_SIZE:
                raise ValueError("incomplete results")
            for row in rows:
                place = normalize(row, kind, start, today)
                if place:
                    identity = (place["name"], place["address"], place["kind"], place["permitDate"])
                    places[identity] = place
            if total <= page * PAGE_SIZE:
                break
        else:
            raise ValueError("pagination safety limit exceeded")
    ordered = sorted(places.values(), key=lambda p: (p["permitDate"], p["kind"], p["name"]), reverse=True)
    return dict(updatedAt=today.isoformat(), places=ordered)


def write(data):
    temporary = OUT.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(OUT)


def prior_snapshot(today):
    data = download(SNAPSHOT, 1_500_000)
    if not isinstance(data, dict) or not isinstance(data.get("places"), list):
        raise ValueError("invalid snapshot")
    updated = dt.date.fromisoformat(data.get("updatedAt") or "")
    if updated > today:
        raise ValueError("future snapshot")
    places = []
    for place in data["places"]:
        if not isinstance(place, dict) or place.get("kind") not in ("restaurant", "cafe"):
            raise ValueError("invalid saved listing")
        name, address = place.get("name"), place.get("address")
        if not isinstance(name, str) or not name.strip() or not isinstance(address, str) or not REGION.search(address):
            raise ValueError("invalid saved listing")
        permit = dt.date.fromisoformat(place.get("permitDate") or "")
        if today - dt.timedelta(days=29) <= permit <= today:
            places.append(dict(name=name, address=address, kind=place["kind"], permitDate=permit.isoformat()))
    return dict(updatedAt=updated.isoformat(), places=places)


def main():
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    key = os.environ.get("NEW_TABLE_DATA_GO_KR_KEY", "").strip()
    errors = (OSError, URLError, ValueError, KeyError, TypeError, AttributeError)
    if key:
        try:
            data = collect(today, key)
            write(data)
            print(f"New Table: collected {len(data['places'])} public listings.")
            return
        except errors:
            # Never print URLs, payloads, exception details, or the API key.
            print("::warning::New Table refresh failed. Check API key and both service approvals.")
    else:
        print("::notice::NEW_TABLE_DATA_GO_KR_KEY is not configured.")
    try:
        write(prior_snapshot(today))
        print("New Table: retained the last published snapshot.")
    except errors:
        print("::notice::No valid previous snapshot; using the checked-in empty state.")


if __name__ == "__main__":
    main()
