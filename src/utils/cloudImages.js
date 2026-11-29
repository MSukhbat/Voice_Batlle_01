// Browser-only Wikimedia Commons image lookup. No Python or local image downloads.
// Search results are candidates, NOT guaranteed to represent the answer correctly.
const ENDPOINT = "https://commons.wikimedia.org/w/api.php";
const cache = new Map();
const supported = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function findCommonsImage(question) {
  const key = question.id;
  if (cache.has(key)) return cache.get(key);
  const query = String(
    question.imageSearchQuery || question.answerEn || question.answer || "",
  ).trim();
  if (!query) return null;
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: "6",
    gsrlimit: "12",
    prop: "imageinfo",
    iiprop: "url|mime|extmetadata",
    iiurlwidth: "700",
    format: "json",
    origin: "*",
  });
  const response = await fetch(`${ENDPOINT}?${params}`, {
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`Wikimedia HTTP ${response.status}`);
  const json = await response.json();
  const pages = Object.values(json.query?.pages || {});
  const candidates = pages
    .map((p) => ({
      title: p.title,
      url: p.imageinfo?.[0]?.thumburl || p.imageinfo?.[0]?.url,
      sourceUrl: p.imageinfo?.[0]?.descriptionurl,
      license: p.imageinfo?.[0]?.extmetadata?.LicenseShortName?.value || "",
      artist: p.imageinfo?.[0]?.extmetadata?.Artist?.value || "",
    }))
    .filter(
      (p) =>
        p.url &&
        supported.has(
          pages.find((x) => x.title === p.title)?.imageinfo?.[0]?.mime,
        ),
    );
  // Do not auto-select a result: the first search result can be factually wrong.
  cache.set(key, candidates);
  return candidates;
}
