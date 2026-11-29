# Cloud image workflow (no Python required)

This project contains 315 original questions. Existing question answers are retained, not automatically translated or verified.

## Using cloud images
1. Run `npm install` then `npm run dev`.
2. Open Voice Quiz > АСУУЛТЫН САН.
3. Select a question and click `☁ WIKIMEDIA-ААС ЗУРАГ ХАЙХ`.
4. Examine the search results carefully. Click a correct image, then `ХАДГАЛАХ`.
5. Images are referenced by URL and fetched by the browser; no Python download is required.

Wikimedia Commons search may return incorrect/unrelated images. Search results are not automatically approved. Licensing and attribution may be required: open the Commons source page and verify licensing before publication. Browser needs internet; remote sites may be unavailable. Existing LoremFlickr placeholders and local `/images/...` paths in the original questions are not automatically fixed; replace them in Admin. IndexedDB retains old edits. `JSON EXPORT` lets you back up the curated questions.

## Categories
Original 315 questions preserved. The 10th requested category (`HCI болон компьютерийн түүхэн хүмүүс`) is added to the selector but has no newly verified questions yet; the existing `HCI-ийн түүхэн хүмүүс` category remains. No unverified auto-generated questions have been inserted.

## Dataset API architecture
`src/utils/cloudImages.js` queries Wikimedia Commons directly on demand with `fetch`, which is equivalent to `axios.get()` for this use case and avoids adding another dependency. Search is not a translation API. The question's Mongolian answer remains the manually curated label. For large-scale verified imports, add a curated remote JSON catalog (or a small backend) rather than downloading whole datasets in the browser.

Quick Draw original NDJSON files can be huge; do not fetch a whole class NDJSON from the browser for a single sketch. Fruits-360 GitHub tree API is also not a reliable runtime image API. This package does NOT claim to implement direct live fetching of these two full datasets. Their existing questions remain, and their images can be replaced with reviewed Wikimedia or other direct URLs in Admin.

PASS rule: new question, same player, clock keeps running. Correct answer changes turn.
