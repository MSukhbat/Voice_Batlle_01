import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const primaryPath = path.join(root, "public/data/questions.json");
const importPath = path.join(root, "public/data/voice-quiz-questions (3).json");
const removedCategory = "Жимс, жимсгэнэ, хүнсний ногоо";
const imageCategories = new Set([
  "Монгол гэрийн бүтэц",
  "Монголд түгээмэл иддэг хоол",
  "Цагаан идээ",
  "Монголын түүхэн хүмүүс",
]);

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

const pageTitleById = {
  "dairy-001": "Mongolian cuisine", "dairy-002": "Curd", "dairy-003": "Clotted cream",
  "dairy-004": "Cheese", "dairy-005": "Curd", "dairy-006": "Kumis",
  "dairy-007": "Yogurt", "dairy-008": "Mongolian cuisine", "dairy-009": "Clarified butter",
  "dairy-010": "Sour cream", "dairy-011": "Milk", "dairy-012": "Milk",
  "dairy-013": "Curd", "dairy-014": "Mongolian cuisine", "dairy-015": "Curd",
  "dairy-016": "Kaymak", "dairy-017": "Butter", "dairy-018": "Colostrum",
  "dairy-019": "Suutei tsai", "dairy-020": "Mongolian cuisine",
  "foods-001": "Goulash", "foods-002": "Casserole", "foods-003": "Pirozhki",
  "foods-004": "Mongolian cuisine", "foods-005": "Buuz", "foods-006": "Khuushuur",
  "foods-007": "Dumpling", "foods-008": "Tsuivan", "foods-009": "Noodle soup",
  "foods-010": "Suutei tsai", "foods-011": "Khorkhog", "foods-012": "Boodog",
  "foods-013": "Mongolian cuisine", "foods-014": "Fried chicken", "foods-015": "Stir frying",
  "foods-016": "Stir frying", "foods-017": "Dumpling", "foods-018": "Mongolian cuisine",
  "foods-019": "Borts", "foods-020": "Offal", "foods-021": "Mongolian cuisine",
  "foods-022": "Meatball", "foods-023": "Schnitzel", "foods-024": "Schnitzel",
  "foods-025": "Beefsteak", "foods-026": "Fried egg", "foods-027": "Congee",
  "foods-028": "Ramen", "foods-029": "Dumpling", "foods-030": "Soup",
  "ger-001": "Yurt", "ger-002": "Yurt", "ger-003": "Yurt", "ger-004": "Yurt",
  "ger-005": "Yurt", "ger-006": "Yurt", "ger-007": "Yurt", "ger-008": "Yurt",
  "ger-009": "Yurt", "ger-010": "Yurt", "ger-011": "Yurt", "ger-012": "Yurt",
  "ger-013": "Yurt", "ger-014": "Yurt", "ger-015": "Yurt", "ger-016": "Yurt",
  "ger-017": "Yurt", "ger-018": "Yurt", "ger-019": "Yurt", "ger-020": "Yurt",
  "mongolian_history-001": "Genghis Khan", "mongolian_history-002": "Ögedei Khan",
  "mongolian_history-003": "Güyük Khan", "mongolian_history-004": "Möngke Khan",
  "mongolian_history-005": "Kublai Khan", "mongolian_history-006": "Batu Khan",
  "mongolian_history-007": "Sorghaghtani Beki", "mongolian_history-008": "Börte",
  "mongolian_history-009": "Mandukhai Khatun", "mongolian_history-010": "Dayan Khan",
  "mongolian_history-011": "Altan Khan", "mongolian_history-012": "Abtai Sain Khan",
  "mongolian_history-013": "Zanabazar", "mongolian_history-014": "Galdan Boshugtu Khan",
  "mongolian_history-015": "Ligdan Khan", "mongolian_history-016": "Bogd Khan",
  "mongolian_history-017": "Tögs-Ochiryn Namnansüren", "mongolian_history-018": "Mijiddorjiin Khanddorj",
  "mongolian_history-019": "Damdin Sükhbaatar", "mongolian_history-020": "Khorloogiin Choibalsan",
  "mongolian_history-021": "Dogsomyn Bodoo", "mongolian_history-022": "Soliin Danzan",
  "mongolian_history-023": "Yumjaagiin Tsedenbal", "mongolian_history-024": "Dashdorjiin Natsagdorj",
  "mongolian_history-025": "Byambyn Rinchen",
};

function commonsFileImage(fileName, sourceUrl, license = "See source page") {
  const imageUrl = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileName)}?width=900`;
  return {
    image: imageUrl,
    imageUrl,
    imageSource: "Wikimedia Commons",
    sourceUrl,
    license,
    imageStatus: "verified_wikimedia_commons",
    imageVerified: true,
    imageUrlNote: "Direct Wikimedia Commons image; see source page for attribution and licence.",
    fileTitle: fileName,
  };
}

const directImagesById = new Map([
  ["mongolian_history-008", commonsFileImage(
    "Mongolian women.jpg",
    "https://commons.wikimedia.org/wiki/File:Mongolian_women.jpg",
  )],
  ["mongolian_history-009", commonsFileImage(
    "Stèle pour Mandukhaï Khatun.png",
    "https://commons.wikimedia.org/wiki/File:Stèle_pour_Mandukhaï_Khatun.png",
    "CC BY-SA 4.0",
  )],
  ["mongolian_history-014", commonsFileImage(
    "Seal of Galdan Boshugtu Khan.png",
    "https://commons.wikimedia.org/wiki/File:Seal_of_Galdan_Boshugtu_Khan.png",
    "CC BY-SA 4.0",
  )],
  ["mongolian_history-025", commonsFileImage(
    "Bjambyn Rintschen.jpg",
    "https://commons.wikimedia.org/wiki/File:Bjambyn_Rintschen.jpg",
  )],
]);

async function findWikipediaImages(titles) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    titles: titles.join("|"),
    prop: "pageimages|info",
    piprop: "thumbnail|name",
    pithumbsize: "900",
    inprop: "url",
    origin: "*",
  });
  const response = await fetch(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`,
    { headers: { "User-Agent": "VoiceBattleQuiz/1.0 (educational image lookup)" } },
  );
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const data = await response.json();
  return new Map((data.query?.pages || [])
    .filter((page) => page.thumbnail?.source)
    .map((page) => [page.title, {
      image: page.thumbnail.source,
      imageUrl: page.thumbnail.source,
      imageSource: "Wikipedia",
      sourceUrl: page.fullurl,
      license: "See source page",
      imageStatus: "verified_wikipedia_thumbnail",
      imageUrlNote: "Direct thumbnail supplied by Wikipedia; see source page for attribution and licence.",
      fileTitle: page.pageimage || page.title,
    }]));
}

async function getTargetImages(targets) {
  const titles = [...new Set(targets
    .filter((question) => !directImagesById.has(question.id))
    .map((question) => pageTitleById[question.id]))];
  const pagesByTitle = new Map();
  for (let index = 0; index < titles.length; index += 40) {
    const batch = await findWikipediaImages(titles.slice(index, index + 40));
    for (const [title, image] of batch) pagesByTitle.set(title, image);
  }
  const images = new Map();
  const failures = [];
  for (const question of targets) {
    const title = pageTitleById[question.id];
    const image = directImagesById.get(question.id) || pagesByTitle.get(title);
    if (!image) {
      failures.push({ id: question.id, query: title, error: "No Wikipedia thumbnail found" });
      continue;
    }
    images.set(question.id, image);
  }
  return { images, failures };
}

function applyImage(question, image) {
  const { fileTitle, ...fields } = image;
  return { ...question, ...fields };
}

const dryRun = process.argv.includes("--dry-run");
const primary = await readJson(primaryPath);
const imported = await readJson(importPath);
const idsToRemove = new Set(
  imported.filter((question) => question.category === removedCategory).map((question) => question.id),
);

const primaryFiltered = primary.filter((question) => !idsToRemove.has(question.id));
const importedFiltered = imported.filter((question) => question.category !== removedCategory);
const targets = primaryFiltered.filter((question) => imageCategories.has(question.category));
const { images: imagesById, failures } = await getTargetImages(targets);
for (const question of targets) {
  const image = imagesById.get(question.id);
  console.log(image ? `FOUND ${question.id}: ${image.fileTitle}` : `MISSING ${question.id}`);
}

console.log(`\nRemoved records: ${idsToRemove.size}`);
console.log(`Commons images found: ${imagesById.size}/${targets.length}`);
if (failures.length) console.table(failures);

if (!dryRun) {
  if (failures.length) {
    throw new Error("No files were changed because one or more image lookups failed.");
  }
  const update = (questions) => questions.map((question) => {
    const image = imagesById.get(question.id);
    return image ? applyImage(question, image) : question;
  });
  await fs.writeFile(primaryPath, `${JSON.stringify(update(primaryFiltered), null, 2)}\n`, "utf8");
  await fs.writeFile(importPath, `${JSON.stringify(update(importedFiltered), null, 2)}\n`, "utf8");
  console.log("Updated both question files.");
}
