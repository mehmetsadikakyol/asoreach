import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

SF = {"us": 143441, "tr": 143480}


def hints(prefix, country):
    url = "https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?" + urllib.parse.urlencode(
        {"clientApplication": "Software", "term": prefix}
    )
    req = urllib.request.Request(url, headers={"X-Apple-Store-Front": f"{SF[country]},29"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return re.findall(r"<key>term</key>\s*<string>([^<]*)</string>", r.read().decode())


def signal(term, country):
    prefixes = [term[:i] for i in range(1, len(term) + 1)]
    with ThreadPoolExecutor(8) as pool:
        lists = list(pool.map(lambda p: hints(p, country), prefixes))
    for p, lst in zip(prefixes, lists):
        if term in lst:
            return len(p), lst.index(term)
    return None


country = sys.argv[1]
for term in sys.argv[2:]:
    print(f"{term!r:28} {signal(term, country)}")
