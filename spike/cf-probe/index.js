const target = (term, sf) =>
  `https://search.itunes.apple.com/WebObjects/MZStore.woa/wa/search?clientApplication=Software&media=software&term=${encodeURIComponent(term)}`;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const sf = url.searchParams.get("sf") ?? "143441";
    const n = Number(url.searchParams.get("n") ?? "10");
    const out = [];
    for (let i = 0; i < n; i++) {
      const term = `${url.searchParams.get("term") ?? "photo"} ${i}`;
      const t = Date.now();
      const r = await fetch(target(term, sf), { headers: { "X-Apple-Store-Front": `${sf},29`, "User-Agent": url.searchParams.get("ua") ?? "curl/8.7.1" } });
      const body = r.ok ? await r.json() : null;
      out.push({ term, status: r.status, ms: Date.now() - t, ids: body?.pageData?.bubbles?.[0]?.results?.length });
    }
    const hints = await fetch(
      "https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?clientApplication=Software&term=clip",
      { headers: { "X-Apple-Store-Front": `${sf},29` } },
    );
    const lookup = await fetch("https://itunes.apple.com/lookup?id=1562464714&country=us", { headers: { "User-Agent": "curl/8.7.1" } });
    const rss = await fetch("https://itunes.apple.com/us/rss/topgrossingapplications/limit=100/json", { headers: { "User-Agent": "curl/8.7.1" } });
    return Response.json({ search: out, hints: hints.status, lookup: lookup.status, rss: rss.status });
  },
};
