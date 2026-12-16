"""Generate only public, Bundang permit fields in the already-built Pages site."""
import datetime as dt
import json
import os
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlencode
from urllib.request import Request, urlopen

API = "https://apis.data.go.kr/1741000"
SNAPSHOT = "https://h0o0n.github.io/assets/new-table/places.json"
OUT = Path("_site/assets/new-table/places.json")
REGION = re.compile(r"성남시\s+분당구(?:\s|$)")
SOURCES = (("general_restaurants", "restaurant"),)
PAGE_SIZE = 100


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


def collect(today, key, sources=SOURCES):
    start = today - dt.timedelta(days=29)
    datearg = lambda day: day.strftime("%Y%m%d")
    places = {}
    for source, kind in sources:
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
            try:
                total, rows = unpack(download(f"{API}/{source}/info?{query}", 3_000_000, allow_xml=True))
            except SourceError as detail:
                raise SourceError(f"{source}: {detail}") from None
            except (ValueError, KeyError, TypeError, AttributeError):
                raise SourceError(f"{source}: unrecognized JSON schema") from None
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
        if not isinstance(place, dict):
            raise ValueError("invalid saved listing")
        if place.get("kind") != "restaurant":
            continue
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
        available, missing, places = [], [], []
        for source, kind in SOURCES:
            try:
                data = collect(today, key, ((source, kind),))
                places.extend(data["places"])
                available.append(kind)
            except SourceError as detail:
                missing.append(kind)
                print(f"::warning::New Table source failed ({detail}).")
            except errors:
                missing.append(kind)
                print(f"::warning::New Table source failed ({source}: collection error).")
        if available:
            if missing:
                try:
                    previous = prior_snapshot(today)
                    places.extend(p for p in previous["places"] if p["kind"] in missing)
                except errors:
                    pass
            write(dict(updatedAt=today.isoformat(), places=places, unavailableSources=missing))
            print(f"New Table: published {len(places)} public listings; {len(available)}/{len(SOURCES)} sources refreshed.")
            return
    else:
        print("::notice::NEW_TABLE_DATA_GO_KR_KEY is not configured.")
    try:
        snapshot = prior_snapshot(today)
        snapshot["unavailableSources"] = [kind for _, kind in SOURCES]
        write(snapshot)
        print("New Table: retained the last published snapshot.")
    except errors:
        print("::notice::No valid previous snapshot; using the checked-in empty state.")


if __name__ == "__main__":
    main()
