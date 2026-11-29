import { findCommonsImage } from "../utils/cloudImages";
import { useEffect, useRef, useState } from "react";
import "./VoiceQuiz.css";

const DEFAULT_CATEGORIES = [
  "Жимс, жимсгэнэ, хүнсний ногоо",
  "Монгол гэрийн бүтэц",
  "Монголд түгээмэл иддэг хоол",
  "Цагаан идээ",
  "Алдартай брэндийн лого",
  "HCI болон компьютерийн түүхэн хүмүүс",
  "Монголын түүхэн хүмүүс",
  "Drawings",
  "Fruits-360",
  "HCI болон компьютерийн түүхэн хүмүүс",
];
const SEED = [];
const DB_NAME = "voice-quiz-heritage-v2-255";
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("questions"))
        db.createObjectStore("questions", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("questions", "readonly");
    const req = tx.objectStore("questions").getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}
async function dbPut(item) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("questions", "readwrite");
    tx.objectStore("questions").put(item);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}
async function dbDelete(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("questions", "readwrite");
    tx.objectStore("questions").delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}
const clean = (s) =>
  String(s || "")
    .toLocaleLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

// Speech recognition often appends a Mongolian case ending (for example,
// "буузаа" instead of "бууз" or "Чингис хааныг" instead of "Чингис хаан").
// Remove only familiar endings and preserve short words to avoid broad matches.
const speechEndings = [
  "уудаасаа",
  "үүдээсээ",
  "уудаас",
  "үүдээс",
  "уудын",
  "үүдийн",
  "аасаа",
  "ээсээ",
  "оосоо",
  "өөсөө",
  "аар",
  "ээр",
  "оор",
  "өөр",
  "аас",
  "ээс",
  "оос",
  "өөс",
  "ын",
  "ийн",
  "ны",
  "ний",
  "ыг",
  "ийг",
  "тай",
  "тэй",
  "той",
  "руу",
  "рүү",
  "даа",
  "дээ",
  "доо",
  "дөө",
  "аа",
  "ээ",
  "оо",
  "өө",
  "нд",
  "д",
  "т",
  "г",
];

const stemSpeechWord = (word) => {
  let stem = word;
  for (let pass = 0; pass < 2; pass += 1) {
    const ending = speechEndings.find(
      (suffix) => stem.endsWith(suffix) && stem.length - suffix.length >= 3,
    );
    if (!ending) break;
    stem = stem.slice(0, -ending.length);
  }
  return stem;
};

const stemSpeech = (value) =>
  clean(value)
    .split(" ")
    .filter(Boolean)
    .map(stemSpeechWord)
    .join(" ");

const answerVariants = (question) =>
  [...new Set([
    question.answer,
    ...(question.aliases || "").split("|"),
    ...(question.acceptedAnswers || []),
  ].map(clean).filter(Boolean))];

const matches = (spoken, question) => {
  const actual = clean(spoken);
  const stemmedActual = stemSpeech(spoken);

  return answerVariants(question).some((expected) => {
    const stemmedExpected = stemSpeech(expected);
    const isLongEnough = expected.length > 3;
    return (
      actual === expected ||
      (isLongEnough && actual.includes(expected)) ||
      (stemmedExpected.length > 3 &&
        (stemmedActual === stemmedExpected ||
          stemmedActual.includes(stemmedExpected)))
    );
  });
};
const blank = () => ({
  id: "",
  category: DEFAULT_CATEGORIES[0],
  question: "",
  answer: "",
  aliases: "",
  image: "",
  enabled: true,
});
function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export default function VoiceQuiz() {
  const [questions, setQuestions] = useState([]),
    [view, setView] = useState("menu"),
    [form, setForm] = useState(blank()),
    [filter, setFilter] = useState("Бүгд"),
    [selected, setSelected] = useState([]);
  const [cloudCandidates, setCloudCandidates] = useState([]),
    [cloudBusy, setCloudBusy] = useState(false);
  const [players, setPlayers] = useState(["Тоглогч 1", "Тоглогч 2"]),
    [seconds, setSeconds] = useState([60, 60]),
    [active, setActive] = useState(0),
    [current, setCurrent] = useState(null),
    [status, setStatus] = useState(""),
    [heard, setHeard] = useState(""),
    [winner, setWinner] = useState(null),
    [micOn, setMicOn] = useState(false);
  const recognition = useRef(null),
    queue = useRef([]),
    last = useRef(null),
    game = useRef({}),
    busy = useRef(false),
    speechStart = useRef(null);
  const load = async () => {
    try {
      const items = await dbAll();
      const response = await fetch("/data/questions.json");
      if (!response.ok) throw Error("questions.json уншигдсангүй");
      const seed = await response.json();
      if (!items.length) {
        for (const q of seed) await dbPut(q);
        setQuestions(seed);
      } else {
        const ids = new Set(items.map((q) => q.id));
        const added = seed.filter((q) => !ids.has(q.id));
        for (const q of added) await dbPut(q);
        const seedById = new Map(seed.map((q) => [q.id, q]));
        const migrated = [];
        for (const q of items) {
          const updated = seedById.get(q.id);
          const hasNewerSeedImage =
            updated?.image &&
            q.image !== updated.image &&
            ((updated.image.startsWith("/images/") &&
              ["Fruits-360", "Google Quick Draw", "Built-in illustration"].includes(
                q.sourceDataset,
              )) ||
              (typeof q.image === "string" &&
                q.image.includes("loremflickr.com")));
          if (hasNewerSeedImage) {
            const fixed = {
              ...q,
              image: updated.image,
              imageUrl: updated.imageUrl,
              imageSource: updated.imageSource || q.imageSource,
              imageStatus: updated.imageStatus || q.imageStatus,
              sourceDataset: updated.sourceDataset || q.sourceDataset,
              sourceUrl: updated.sourceUrl || q.sourceUrl,
              license: updated.license || q.license,
              imageVerified: updated.imageVerified ?? q.imageVerified,
              imageUrlNote: updated.imageUrlNote || q.imageUrlNote,
            };
            await dbPut(fixed);
            migrated.push(fixed);
          } else migrated.push(q);
        }
        setQuestions([...migrated, ...added]);
      }
    } catch (e) {
      setStatus("Өгөгдлийн сан нээхэд алдаа: " + e.message);
    }
  };
  useEffect(() => {
    load();
    return () => {
      recognition.current?.abort();
    };
  }, []);
  const stopMic = () => {
    recognition.current?.abort();
    recognition.current = null;
    setMicOn(false);
  };
  const next = () => {
    if (!queue.current.length) queue.current = shuffle(game.current.pool || []);
    let item = queue.current.shift();
    if (item?.id === last.current?.id && queue.current.length) {
      queue.current.push(item);
      item = queue.current.shift();
    }
    last.current = item;
    setCurrent(item);
  };
  const begin = () => {
    const pool = questions.filter(
      (q) => q.enabled && selected.includes(q.category),
    );
    if (!pool.length) {
      setStatus("Сонгосон ангилалд идэвхтэй асуулт алга.");
      return;
    }
    stopMic();
    game.current = { pool, active: 0, remaining: [60, 60], running: true };
    queue.current = shuffle(pool);
    last.current = null;
    setSeconds([60, 60]);
    setActive(0);
    setWinner(null);
    setHeard("");
    setStatus("Эхлүүлэх товчийг дарсны дараа микрофоноо асаагаарай.");
    setView("play");
    next();
  };
  const finish = (loser) => {
    game.current.running = false;
    setWinner(1 - loser);
    setSeconds([...game.current.remaining]);
    stopMic();
  };
  const advance = (correct = false) => {
    if (!game.current.running || busy.current) return;
    busy.current = true;
    if (correct) {
      const turn = game.current.active;
      game.current.active = 1 - turn;
      setActive(1 - turn);
    }
    setHeard("");
    setStatus(
      correct
        ? "Зөв! Ээлж солигдлоо."
        : "PASS — шинэ асуулт, таны ээлж үргэлжилнэ.",
    );
    next();
    setTimeout(() => {
      busy.current = false;
    }, 450);
  };
  const answer = (spoken) => {
    if (!game.current.running || busy.current || !current) return;
    setHeard(spoken);
    if (/^(pass|пас|алгас|skip)(\s|$)/i.test(clean(spoken))) {
      advance(false);
      return;
    }
    if (matches(spoken, current)) {
      advance(true);
    } else setStatus("Танигдсан: " + spoken + " — зөв биш бол дахин хэлээрэй.");
  };
  const answerRef = useRef(answer);
  answerRef.current = answer;
  const toggleMic = () => {
    if (recognition.current) {
      stopMic();
      return;
    }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      setStatus(
        "Энэ браузер Speech Recognition дэмжихгүй байна. Chrome/Edge ашиглаарай, эсвэл гараар тоглоорой.",
      );
      return;
    }
    const r = new Speech();
    r.lang = "mn-MN";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) answerRef.current(e.results[i][0].transcript);
      }
    };
    r.onerror = (e) => {
      setStatus("Микрофон/танилтын алдаа: " + e.error);
      if (e.error === "not-allowed" || e.error === "language-not-supported")
        stopMic();
    };
    r.onend = () => {
      if (recognition.current === r && game.current.running) {
        try {
          r.start();
        } catch {
          setMicOn(false);
        }
      }
    };
    try {
      r.start();
      recognition.current = r;
      setMicOn(true);
      setStatus(
        "Микрофон сонсож байна. Монгол хэлний танилт төхөөрөмжөөс хамаарна.",
      );
    } catch (e) {
      setStatus(e.message);
    }
  };
  useEffect(() => {
    if (view !== "play" || winner !== null) return;
    let previous = performance.now();
    const id = setInterval(() => {
      const now = performance.now(),
        dt = Math.min((now - previous) / 1000, 0.3);
      previous = now;
      if (!game.current.running || busy.current) return;
      const t = game.current.active;
      game.current.remaining[t] = Math.max(0, game.current.remaining[t] - dt);
      setSeconds([...game.current.remaining]);
      if (game.current.remaining[t] === 0) finish(t);
    }, 50);
    return () => clearInterval(id);
  }, [view, winner]);
  const save = async (e) => {
    e.preventDefault();
    if (!form.question.trim() || !form.answer.trim()) return;
    const item = {
      ...form,
      id: form.id || crypto.randomUUID(),
      category: form.category.trim(),
      question: form.question.trim(),
      answer: form.answer.trim(),
    };
    await dbPut(item);
    await load();
    setForm(blank());
    setStatus("Асуулт хадгалагдлаа.");
  };
  const remove = async (q) => {
    if (!window.confirm("Энэ асуултыг устгах уу?")) return;
    await dbDelete(q.id);
    await load();
  };
  const upload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setStatus("Зураг 2MB-аас бага байх ёстой.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      setForm((f) => ({ ...f, image: String(reader.result) }));
    reader.readAsDataURL(file);
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(questions, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "voice-quiz-questions.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const importData = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw Error("JSON массив байх ёстой");
      for (const q of data) {
        if (
          typeof q.question !== "string" ||
          typeof q.answer !== "string" ||
          typeof q.category !== "string"
        )
          continue;
        await dbPut({
          ...blank(),
          ...q,
          id: q.id || crypto.randomUUID(),
          image: q.image || q.imageUrl || "",
          aliases: q.aliases || (q.acceptedAnswers || []).join("|"),
        });
      }
      await load();
      setStatus("Асуултууд импортлогдлоо.");
    } catch (err) {
      setStatus("Импортын алдаа: " + err.message);
    }
    e.target.value = "";
  };
  const searchCloud = async (q) => {
    setCloudBusy(true);
    setCloudCandidates([]);
    try {
      const results = await findCommonsImage(q);
      setCloudCandidates(results || []);
      setStatus(
        results?.length
          ? "Зургийг сонгохын өмнө асуулттайгаа таарч байгаа эсэхийг шалгаарай."
          : "Тохирох зураг олдсонгүй. Өөр түлхүүр үгээр хайгаарай.",
      );
    } catch (e) {
      setStatus("Wikimedia хайлтын алдаа: " + e.message);
    } finally {
      setCloudBusy(false);
    }
  };
  const chooseCloud = (candidate) => {
    setForm((f) => ({
      ...f,
      image: candidate.url,
      sourceUrl: candidate.sourceUrl,
      license: candidate.license,
      verified: true,
    }));
    setCloudCandidates([]);
    setStatus("Зургийн URL сонгогдлоо. ХАДГАЛАХ товчийг дараарай.");
  };
  const categories = [
    ...new Set([...DEFAULT_CATEGORIES, ...questions.map((q) => q.category)]),
  ];
  useEffect(() => {
    if (!selected.length && categories.length) setSelected(categories);
  }, [questions.length]);
  return (
    <main className="vq">
      <header className="vq-nav">
        <a href="/">
          ✦ AIRSPACE<span>.</span>Team6
        </a>

        <button
          onClick={() => {
            stopMic();
            game.current.running = false;
            setView("menu");
          }}
        >
          НҮҮР
        </button>
      </header>
      {view === "menu" && (
        <div className="vq-wrap">
          <p className="vq-kicker">SPEECH RECOGNITION × MONGOLIAN HERITAGE</p>
          <h1>
            ДУУТ <em>ТУЛААН.</em>
          </h1>
          <p className="vq-sub">
            Нэг самбар. Хоёр тоглогч. Тус бүр 60 секунд. Зөв хариулбал ээлж
            солигдоно. PASS хийвэл шинэ асуулт гарч, таны цаг үргэлжилнэ. Цаг нь
            түрүүлж дууссан хүн ялагдана.
          </p>
          <div className="vq-panel">
            <h2>ТОГЛОГЧИД</h2>
            <div className="vq-two">
              {players.map((p, i) => (
                <label key={i}>
                  PLAYER {i + 1}
                  <input
                    value={p}
                    onChange={(e) =>
                      setPlayers((v) =>
                        v.map((x, j) => (i === j ? e.target.value : x)),
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <h2>АСУУЛТЫН АНГИЛАЛ</h2>
            <div className="vq-chips">
              {categories.map((c) => (
                <label key={c} className="vq-chip">
                  <input
                    type="checkbox"
                    checked={selected.includes(c)}
                    onChange={(e) =>
                      setSelected((s) =>
                        e.target.checked ? [...s, c] : s.filter((x) => x !== c),
                      )
                    }
                  />
                  {c}
                </label>
              ))}
            </div>
            <p className="vq-muted">
              Зургуудыг Admin → Wikimedia хайлт ашиглан cloud URL-аар холбож
              болно. Зөв зураг мөн эсэхийг заавал шалгана.
            </p>
            <p className="vq-muted">
              {
                questions.filter(
                  (q) => q.enabled && selected.includes(q.category),
                ).length
              }{" "}
              идэвхтэй асуулт · Дуусвал дахин холиж тоглоно
            </p>
            <div className="vq-actions">
              <button className="vq-primary" onClick={begin}>
                ТОГЛООМ ЭХЛҮҮЛЭХ ↗
              </button>
              <button onClick={() => setView("admin")}>⚙ АСУУЛТЫН САН</button>
            </div>
          </div>
        </div>
      )}
      {view === "play" && (
        <div className="vq-wrap">
          <div className="vq-timers">
            {players.map((p, i) => (
              <div
                key={i}
                className={
                  "vq-timer " +
                  (active === i && winner === null ? "vq-active" : "")
                }
              >
                <small>
                  PLAYER {i + 1} · {p || "Тоглогч"}
                </small>
                <strong>
                  {Math.ceil(seconds[i]).toString().padStart(2, "0")}.
                  <span>{Math.floor((seconds[i] % 1) * 10)}</span>
                </strong>
                <div className="vq-progress">
                  <div style={{ width: (seconds[i] / 60) * 100 + "%" }} />
                </div>
                <small>
                  {winner === null
                    ? active === i
                      ? "● ТАНЫ ЭЭЛЖ"
                      : "ХҮЛЭЭЖ БАЙНА"
                    : winner === i
                      ? "🏆 ЯЛАГЧ"
                      : "ЯЛАГДСАН"}
                </small>
              </div>
            ))}
          </div>
          {winner !== null ? (
            <div className="vq-panel vq-center">
              <div className="vq-trophy">🏆</div>
              <h1>{players[winner]} ЯЛЛАА!</h1>
              <p>Нөгөө тоглогчийн 60 секунд түрүүлж дууслаа.</p>
              <button className="vq-primary" onClick={begin}>
                ДАХИН ТОГЛОХ
              </button>
              <button onClick={() => setView("menu")}>ЦЭС РҮҮ</button>
            </div>
          ) : (
            <div className="vq-question">
              <div className="vq-question-top">
                <span>{current?.category}</span>
                <span>
                  🎙 {micOn ? "СОНСОЖ БАЙНА" : "МИКРОФОН УНТРААЛТТАЙ"}
                </span>
              </div>
              {current?.image && (
                <img
                  src={current.image}
                  alt="Таах зураг"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    setStatus(
                      "Энэ асуултын зураг ачаалагдсангүй. Admin хэсэгт URL-ийг засна уу.",
                    );
                  }}
                />
              )}
              <h2>{current?.question}</h2>
              {!current?.image && (
                <div className="vq-word">
                  {current?.category === "HCI / IT"
                    ? current?.question.match(
                        /\b(HCI|GUI|ASR|UX|UI|API|VUI|NLP)\b/,
                      )?.[0] || "?"
                    : "?"}
                </div>
              )}
              <p className="vq-muted">
                {players[active]} хариулна · Зөв хариулт → ээлж солигдоно · PASS
                → өөрөө үргэлжлүүлнэ
              </p>
              <div className="vq-heard">
                {heard ? "🎙 " + heard : "Дуут хариултыг хүлээж байна..."}
              </div>
              <div className="vq-actions">
                <button className="vq-primary" onClick={toggleMic}>
                  {micOn ? "■ МИКРОФОН ЗОГСООХ" : "🎙 МИКРОФОН АСААХ"}
                </button>
                <button onClick={() => advance(false)}>PASS ↗</button>
                <button onClick={() => advance(true)}>✓ ЗӨВ (НӨӨЦ)</button>
              </div>
              <details className="vq-manual">
                <summary>Гараар хариулт шалгах / тестлэх</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    answer(e.currentTarget.elements.spoken.value);
                    e.currentTarget.reset();
                  }}
                >
                  <input name="spoken" placeholder="Хариултаа бич" />
                  <button>ШАЛГАХ</button>
                </form>
              </details>
            </div>
          )}
        </div>
      )}
      {view === "admin" && (
        <div className="vq-wrap">
          <div className="vq-admin-head">
            <div>
              <p className="vq-kicker">CONTENT MANAGEMENT</p>
              <h1>
                АСУУЛТЫН <em>САН.</em>
              </h1>
            </div>
            <button onClick={() => setView("menu")}>← ТОГЛООМ РУУ</button>
          </div>
          <div className="vq-admin-grid">
            <form className="vq-panel vq-form" onSubmit={save}>
              <h2>{form.id ? "АСУУЛТ ЗАСАХ" : "ШИНЭ АСУУЛТ НЭМЭХ"}</h2>
              <label>
                Ангилал
                <input
                  list="vq-categories"
                  required
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, category: e.target.value }))
                  }
                />
                <datalist id="vq-categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              <label>
                Асуулт
                <input
                  required
                  value={form.question}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, question: e.target.value }))
                  }
                  placeholder="Энэ ямар цагаан идээ вэ?"
                />
              </label>
              <label>
                Зургийн URL
                <input
                  value={form.image?.startsWith("data:") ? "" : form.image}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, image: e.target.value }))
                  }
                  placeholder="https://... эсвэл /images/..."
                />
              </label>
              <label>
                Зураг файлаар оруулах (сонголттой)
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={upload}
                />
              </label>
              {form.image && (
                <div>
                  <img
                    className="vq-preview"
                    src={form.image}
                    alt="Урьдчилан харах"
                  />
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, image: "" }))}
                  >
                    Зураг арилгах
                  </button>
                </div>
              )}
              <label>
                Зөв хариулт
                <input
                  required
                  value={form.answer}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, answer: e.target.value }))
                  }
                />
              </label>
              <label>
                Бусад зөвшөөрөх хариулт (| тэмдэгтээр тусгаарла)
                <input
                  value={form.aliases}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, aliases: e.target.value }))
                  }
                  placeholder="өөр нэр|өөр дуудлага"
                />
              </label>
              <label className="vq-chip">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, enabled: e.target.checked }))
                  }
                />{" "}
                Идэвхтэй
              </label>
              <div className="vq-actions">
                <button className="vq-primary" type="submit">
                  ХАДГАЛАХ
                </button>
                <button type="button" onClick={() => setForm(blank())}>
                  ЦЭВЭРЛЭХ
                </button>
              </div>
            </form>
            <div className="vq-panel">
              <h2>АСУУЛТУУД · {questions.length}</h2>
              <div className="vq-actions">
                <button onClick={exportData}>↓ JSON EXPORT</button>
                <label className="vq-import">
                  ↑ JSON IMPORT
                  <input
                    type="file"
                    accept="application/json"
                    onChange={importData}
                    hidden
                  />
                </label>
              </div>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option>Бүгд</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <div className="vq-items">
                {questions
                  .filter((q) => filter === "Бүгд" || q.category === filter)
                  .map((q) => (
                    <div className="vq-item" key={q.id}>
                      {q.image && <img src={q.image} alt="" />}
                      <div>
                        <small>
                          {q.category} · {q.enabled ? "ИДЭВХТЭЙ" : "ИДЭВХГҮЙ"}
                        </small>
                        <b>{q.question}</b>
                        <span>Хариулт: {q.answer}</span>
                      </div>
                      <button onClick={() => setForm(q)}>ЗАСАХ</button>
                      <button onClick={() => remove(q)}>✕</button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {status && (
        <div className="vq-status" role="status">
          {status}
          <button onClick={() => setStatus("")}>×</button>
        </div>
      )}
    </main>
  );
}
