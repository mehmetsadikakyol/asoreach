import json
import sys
import time
import urllib.parse
import urllib.request

STOREFRONTS = {"us": 143441, "tr": 143480, "gb": 143444, "de": 143443}
UA = "AppStore/3.0 iOS/18.0 model/iPhone16,2 hwp/t8130 build/22A3354 (6; dt:290) AMS/1"


def search_ids(term, country):
    url = "https://search.itunes.apple.com/WebObjects/MZStore.woa/wa/search?" + urllib.parse.urlencode(
        {"clientApplication": "Software", "media": "software", "term": term}
    )
    req = urllib.request.Request(url, headers={"X-Apple-Store-Front": f"{STOREFRONTS[country]},29", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        data = json.load(r)
    return [x["id"] for b in data["pageData"]["bubbles"] for x in b["results"]]


def main():
    app_id, country, terms = sys.argv[1], sys.argv[2], sys.argv[3:]
    for term in terms:
        t = time.time()
        ids = search_ids(term, country)
        rank = ids.index(app_id) + 1 if app_id in ids else None
        print(f"{term!r:30} rank={rank} of {len(ids)}  ({time.time() - t:.2f}s)")


main()
