const headers = (sf) => ({ "X-Apple-Store-Front": `${sf},29`, "User-Agent": "curl/8.7.1" });

export const handler = async ({ sf = "143441", n = 10, term = "photo" }) => {
  const search = [];
  for (let i = 0; i < n; i++) {
    const r = await fetch(
      `https://search.itunes.apple.com/WebObjects/MZStore.woa/wa/search?clientApplication=Software&media=software&term=${encodeURIComponent(`${term} ${i}`)}`,
      { headers: headers(sf) },
    );
    const body = r.ok ? await r.json() : null;
    search.push([r.status, body?.pageData?.bubbles?.[0]?.results?.length ?? null]);
  }
  const status = async (url, h = {}) => (await fetch(url, { headers: h })).status;
  return {
    search,
    hints: await status("https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?clientApplication=Software&term=clip", headers(sf)),
    lookup: await status("https://itunes.apple.com/lookup?id=1562464714&country=us"),
    rss: await status("https://itunes.apple.com/us/rss/topgrossingapplications/limit=100/json"),
  };
};
