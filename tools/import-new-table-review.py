"""Import a single public review from a repository-owner GitHub issue."""
import datetime as dt
import json
import os
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

OWNER_ID = 87797678
REPO_ID = 622798605
PREFIX = "[신상맛집 후기 등록]"
MARKER = "NEW_TABLE_REVIEW_V1"
DESTINATION = Path("assets/new-table/reviews.json")
METROS = frozenset(("서울","서울특별시","서울시","부산","부산광역시","대구","대구광역시","인천","인천광역시","광주","광주광역시","대전","대전광역시","울산","울산광역시","세종","세종특별자치시"))
LOCAL_CITY = re.compile(r"[가-힣]{2,}(?:시|군)")
SAFE_NAME = re.compile(r"[A-Za-z0-9_-]{1,80}")
SAFE_LOG = re.compile(r"[0-9]{1,30}")


def naver_post(raw):
    if not isinstance(raw, str) or len(raw) > 420:
        return ""
    try:
        url = urlsplit(raw.strip())
        if url.scheme != "https" or url.netloc not in ("blog.naver.com", "m.blog.naver.com"):
            return ""
        match = re.fullmatch(r"/([A-Za-z0-9_-]{1,80})/([0-9]{1,30})/?", url.path)
        if match:
            blog, log = match.groups()
        elif url.path == "/PostView.naver":
            query = parse_qs(url.query, max_num_fields=24)
            blog, log = query.get("blogId", [""])[0], query.get("logNo", [""])[0]
            if not SAFE_NAME.fullmatch(blog) or not SAFE_LOG.fullmatch(log):
                return ""
        else:
            return ""
        return "https://blog.naver.com/" + blog + "/" + log
    except ValueError:
        return ""


def image_url(raw):
    if not isinstance(raw, str) or len(raw) > 320:
        return ""
    try:
        url = urlsplit(raw.strip())
        if url.scheme != "https" or url.query or url.fragment:
            return ""
        if url.netloc == "h0o0n.github.io" and re.fullmatch(r"/(?:img|assets)/[A-Za-z0-9_./-]+\.(?:avif|webp|png|jpe?g)", url.path, re.I) and ".." not in url.path:
            return url.geturl()
        if url.netloc == "github.com" and re.fullmatch(r"/user-attachments/assets/[0-9a-fA-F-]{36}", url.path):
            return url.geturl()
    except ValueError:
        pass
    return ""


def clean(value, limit, required=False, multiline=False):
    if not isinstance(value,str):
        raise ValueError("wrong field type")
    value = unicodedata.normalize("NFC", value).replace("\r\n", "\n").strip()
    if len(value) > limit or (required and not value):
        raise ValueError("invalid field length")
    if any(unicodedata.category(ch).startswith("C") and not (multiline and ch == "\n") for ch in value):
        raise ValueError("unsupported characters")
    return value


def parse_event(event):
    issue = event.get("issue") or {}
    if (event.get("action") != "opened" or event.get("repository", {}).get("id") != REPO_ID or
        event.get("sender", {}).get("id") != OWNER_ID or issue.get("user", {}).get("id") != OWNER_ID or
        issue.get("author_association") != "OWNER" or issue.get("pull_request") or
        not (issue.get("title") or "").startswith(PREFIX)):
        raise ValueError("not an authorized owner submission")
    body = issue.get("body", "")
    if not isinstance(body,str) or len(body) > 7000:
        raise ValueError("invalid submission body")
    lines = body.strip().splitlines()
    if len(lines) != 2 or lines[0].strip() != MARKER:
        raise ValueError("invalid submission format")
    obj = json.loads(lines[1])
    if not isinstance(obj,dict):
        raise ValueError("invalid submission record")
    name = clean(obj.get("name", ""),120,required=True)
    address = clean(obj.get("address", ""),240,required=True)
    parts = address.split()
    local = (parts[1] if len(parts) > 1 and parts[0].endswith("도") else parts[0]) if parts else ""
    if len(parts) < 3 or not re.search(r"[0-9]", address) or not (
        parts[0] in METROS or LOCAL_CITY.fullmatch(local)
    ):
        raise ValueError("a Korean address with a city and building number is required")
    visited_str = obj.get("visitedOn", "")
    if not isinstance(visited_str,str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", visited_str):
        raise ValueError("invalid visit date")
    visited = dt.date.fromisoformat(visited_str)
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    if visited > today or visited < dt.date(1990,1,1):
        raise ValueError("invalid visit date")
    url = naver_post(obj.get("url"))
    if not url:
        raise ValueError("direct public Naver Blog post link required")
    review = {"name":name,"address":address,"visitedOn":visited.isoformat(),"url":url}
    for field, limit in (("note",90),("body",380)):
        value = clean(obj.get(field,""),limit,multiline=field=="body")
        if value:
            review[field]=value
    photo = obj.get("photo","")
    if photo:
        image = image_url(photo)
        if not image:
            raise ValueError("photo must be a public site asset or GitHub attachment URL")
        review["photo"]=image
    return review


def identity(record):
    def normal(value):
        return "".join(unicodedata.normalize("NFC",value).lower().split())
    return normal(record["name"]), normal(record["address"])


def upsert(review, destination=DESTINATION):
    original = json.loads(destination.read_text(encoding="utf-8"))
    if not isinstance(original,dict) or not isinstance(original.get("reviews"),list):
        raise ValueError("invalid existing review file")
    key = identity(review)
    entries = [entry for entry in original["reviews"] if identity(entry) != key]
    entries.append(review)
    entries.sort(key=lambda entry:(entry.get("visitedOn",""),entry["name"]),reverse=True)
    original["reviews"]=entries
    temporary=destination.with_suffix(".new")
    temporary.write_text(json.dumps(original,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    temporary.replace(destination)


if __name__ == "__main__":
    try:
        payload=json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
        upsert(parse_event(payload))
        print("Validated an owner-approved review.")
    except (OSError,ValueError,TypeError,KeyError) as exc:
        # Log a generic reason; never log issue data or raw parser errors.
        print("Review not imported. Check author, date, city address and link.",file=sys.stderr)
        sys.exit(1)
