import { useEffect, useRef, useState } from "react";
import {
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  runTransaction,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import VoiceSetup from "./VoiceSetup";
import "./TankGame.css";
import "./TankArenaMultiplayer.css";
const W = 900,
  H = 520,
  PI = Math.PI;
const obstacles = [
  { x: 200, y: 85, w: 85, h: 90 },
  { x: 585, y: 340, w: 100, h: 75 },
  { x: 405, y: 205, w: 85, h: 100 },
];
const init = () => ({
  p1: { x: 100, y: 260, a: 0, hp: 3, mode: "spin", until: 0 },
  p2: { x: 800, y: 260, a: PI, hp: 3, mode: "spin", until: 0 },
  bullets: [],
  winner: null,
  tick: 0,
});
const collide = (x, y, r = 19) =>
  obstacles.some(
    (o) => x + r > o.x && x - r < o.x + o.w && y + r > o.y && y - r < o.y + o.h,
  );
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function tank(ctx, p, color) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.a);
  ctx.fillStyle = "#080e17";
  ctx.fillRect(-21, -20, 42, 10);
  ctx.fillRect(-21, 10, 42, 10);
  ctx.fillStyle = color;
  ctx.fillRect(-16, -15, 32, 30);
  ctx.fillRect(0, -5, 31, 10);
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, PI * 2);
  ctx.fill();
  ctx.restore();
}
function paint(canvas, s) {
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#0d1725";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#24364a";
  for (let x = 0; x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  obstacles.forEach((o) => {
    ctx.fillStyle = "#334155";
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = "#61758a";
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  });
  tank(ctx, s.p1, "#a8f36b");
  tank(ctx, s.p2, "#ff6575");
  s.bullets.forEach((b) => {
    ctx.fillStyle = b.owner === "p1" ? "#dcff9e" : "#ffc0a1";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 5, 0, PI * 2);
    ctx.fill();
  });
}
function apply(s, slot, word, now) {
  if (s.winner) return;
  const p = s[slot];
  if (word === "Урагшаа") {
    p.mode = "forward";
    p.until = now + 600;
  } else if (word === "Эргэлд") {
    p.mode = "spin";
  } else if (word === "Галла") {
    if (now - (p.lastShot || 0) < 450) return;
    p.lastShot = now;
    s.bullets.push({
      x: p.x + Math.cos(p.a) * 32,
      y: p.y + Math.sin(p.a) * 32,
      a: p.a,
      owner: slot,
    });
  }
}
function simulate(s, dt, now) {
  if (s.winner) return;
  for (const slot of ["p1", "p2"]) {
    const p = s[slot];
    if (p.mode === "forward" && now > p.until) p.mode = "spin";
    if (p.mode === "spin") p.a = (p.a + (PI / 2) * dt) % (PI * 2);
    if (p.mode === "forward") {
      const x = clamp(p.x + Math.cos(p.a) * 160 * dt, 23, W - 23),
        y = clamp(p.y + Math.sin(p.a) * 160 * dt, 23, H - 23);
      if (!collide(x, y)) {
        p.x = x;
        p.y = y;
      }
    }
  }
  s.bullets = s.bullets.filter((b) => {
    b.x += Math.cos(b.a) * 320 * dt;
    b.y += Math.sin(b.a) * 320 * dt;
    if (b.x < 0 || b.x > W || b.y < 0 || b.y > H || collide(b.x, b.y, 4))
      return false;
    const enemy = s[b.owner === "p1" ? "p2" : "p1"];
    if (Math.hypot(b.x - enemy.x, b.y - enemy.y) < 22) {
      enemy.hp = Math.max(0, enemy.hp - 1);
      if (!enemy.hp) s.winner = b.owner;
      return false;
    }
    return true;
  });
  s.tick++;
}
const identity = () => {
  let v = sessionStorage.getItem("tank-arena-id");
  if (!v) {
    v = crypto.randomUUID();
    sessionStorage.setItem("tank-arena-id", v);
  }
  return v;
};
const code = () => Math.random().toString(36).slice(2, 8).toUpperCase();
export default function TankArenaMultiplayer() {
  const id = useRef(identity()),
    canvas = useRef(null),
    roomRef = useRef(null),
    slotRef = useRef(null),
    hostRef = useRef(false),
    engine = useRef(init()),
    lastSeq = useRef({ p1: 0, p2: 0 }),
    sendSeq = useRef(0),
    lastShot = useRef(0),
    lastVoice = useRef({ word: "", at: 0 });
  const [room, setRoom] = useState(""),
    [joinCode, setJoinCode] = useState(""),
    [name, setName] = useState("Player"),
    [data, setData] = useState(null),
    [slot, setSlot] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [setup, setSetup] = useState(false),
    [voiceStatus, setVoiceStatus] = useState(
      "Voice Setup ашиглан микрофоноо асаана",
    ),
    [lastCommand, setLastCommand] = useState("—"),
    [latency, setLatency] = useState(null);
  const doCommand = async (word) => {
    if (!slotRef.current || !roomRef.current || data?.status !== "playing")
      return;
    const now = performance.now();
    if (word === "Галла" && now - lastShot.current < 450) return;
    if (word === lastVoice.current.word && now - lastVoice.current.at < 650)
      return;
    lastVoice.current = { word, at: now };
    if (word === "Галла") lastShot.current = now;
    setLastCommand(word);
    const s = slotRef.current;
    const next = ++sendSeq.current;
    const sent = performance.now();
    try {
      await updateDoc(roomRef.current, {
        [`commands.${s}`]: { seq: next, word, at: Date.now() },
      });
      setLatency(Math.round(performance.now() - sent));
    } catch (e) {
      setError("Команд илгээхэд алдаа: " + e.message);
    }
  };
  const commandRef = useRef(doCommand);
  commandRef.current = doCommand;
  useEffect(() => {
    if (!room) return;
    const r = doc(db, "tankArenaRooms", room);
    roomRef.current = r;
    const unsub = onSnapshot(
      r,
      (snap) => {
        if (!snap.exists()) {
          setError("Өрөө олдсонгүй");
          return;
        }
        const v = snap.data();
        setData(v);
        const mine =
          v.p1?.id === id.current
            ? "p1"
            : v.p2?.id === id.current
              ? "p2"
              : null;
        slotRef.current = mine;
        hostRef.current = mine === "p1";
        setSlot(mine);
        if (v.game && !hostRef.current) engine.current = v.game;
      },
      (e) => setError("Firebase: " + e.message),
    );
    return () => {
      unsub();
      roomRef.current = null;
    };
  }, [room]);
  useEffect(() => {
    if (
      !data ||
      data.status !== "playing" ||
      !hostRef.current ||
      !roomRef.current
    )
      return;
    const ref = roomRef.current;
    engine.current = data.game || init();
    lastSeq.current = {
      p1: data.commands?.p1?.seq || 0,
      p2: data.commands?.p2?.seq || 0,
    };
    let running = true,
      last = performance.now(),
      lastSync = 0;
    const timer = setInterval(() => {
      if (!running) return;
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.06);
      last = now;
      for (const s of ["p1", "p2"]) {
        const c = latest.current?.commands?.[s];
        if (c && c.seq > lastSeq.current[s]) {
          lastSeq.current[s] = c.seq;
          apply(engine.current, s, c.word, now);
        }
      }
      simulate(engine.current, dt, now);
      if (now - lastSync > 160) {
        lastSync = now;
        updateDoc(ref, {
          game: JSON.parse(JSON.stringify(engine.current)),
          ...(engine.current.winner ? { status: "finished" } : {}),
        }).catch((e) => setError("Sync: " + e.message));
      }
    }, 33);
    return () => {
      running = false;
      clearInterval(timer);
    };
  }, [data?.status, room, slot]);
  const latest = useRef(data);
  latest.current = data;
  useEffect(() => {
    let frame;
    const draw = () => {
      paint(canvas.current, engine.current);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [room]);
  useEffect(() => {
    const map = {
      w: "Урагшаа",
      ArrowUp: "Урагшаа",
      d: "Эргэлд",
      ArrowRight: "Эргэлд",
      " ": "Галла",
    };
    const onKey = (e) => {
      if (e.target?.tagName === "INPUT") return;
      if (map[e.key] && !e.repeat) {
        e.preventDefault();
        commandRef.current(map[e.key]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      let c = code(),
        r = doc(db, "tankArenaRooms", c);
      for (let i = 0; i < 4 && (await getDoc(r)).exists(); i++) {
        c = code();
        r = doc(db, "tankArenaRooms", c);
      }
      if ((await getDoc(r)).exists()) throw Error("Room code үүсгэж чадсангүй");
      await setDoc(r, {
        createdAt: Date.now(),
        status: "waiting",
        p1: { id: id.current, name: name.trim() || "Player 1", ready: false },
        p2: null,
        commands: { p1: { seq: 0, word: "" }, p2: { seq: 0, word: "" } },
        game: init(),
      });
      setRoom(c);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const join = async () => {
    const c = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) {
      setError("6 тэмдэгттэй room code оруулна уу");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = doc(db, "tankArenaRooms", c);
      await runTransaction(db, async (t) => {
        const snap = await t.get(r);
        if (!snap.exists()) throw Error("Room олдсонгүй");
        const v = snap.data();
        if (v.status !== "waiting") throw Error("Тоглолт аль хэдийн эхэлсэн");
        if (v.p2 && v.p2.id !== id.current) throw Error("Өрөө дүүрсэн");
        if (v.p1.id === id.current) return;
        t.update(r, {
          p2: { id: id.current, name: name.trim() || "Player 2", ready: false },
        });
      });
      setRoom(c);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const ready = async () => {
    try {
      await updateDoc(roomRef.current, {
        [`${slot}.ready`]: !data[slot].ready,
      });
    } catch (e) {
      setError(e.message);
    }
  };
  const start = async () => {
    if (!data.p1?.ready || !data.p2?.ready) return;
    try {
      await updateDoc(roomRef.current, {
        game: init(),
        commands: { p1: { seq: 0, word: "" }, p2: { seq: 0, word: "" } },
        status: "playing",
      });
      engine.current = init();
      lastSeq.current = { p1: 0, p2: 0 };
      sendSeq.current = 0;
    } catch (e) {
      setError(e.message);
    }
  };
  const rematch = async () => {
    try {
      await updateDoc(roomRef.current, {
        status: "waiting",
        game: init(),
        "p1.ready": false,
        "p2.ready": false,
        commands: { p1: { seq: 0, word: "" }, p2: { seq: 0, word: "" } },
      });
      engine.current = init();
      sendSeq.current = 0;
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <main className="tank-page">
      <header className="tank-header">
        <a href="/">← BACK TO LOBBY</a>
        <span>VOICE BATTLE / ONLINE PvP</span>
        <strong>TANK ARENA</strong>
      </header>
      <div className="tank-heading">
        <div>
          <small>HCI / SPEECH RECOGNITION</small>
          <h1>VOICE TANK ARENA</h1>
          <p>2 тоглогч · Online PvP · Local Voice Recognition</p>
        </div>
      </div>
      {!room ? (
        <div className="arena-lobby">
          <h2>CREATE OR JOIN ROOM</h2>
          <label>
            Тоглогчийн нэр
            <input
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button disabled={busy} onClick={create}>
            + CREATE ROOM
          </button>
          <div className="arena-join">
            <input
              value={joinCode}
              maxLength={6}
              placeholder="ROOM CODE"
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            />
            <button disabled={busy} onClick={join}>
              JOIN ROOM
            </button>
          </div>
          <p>
            Хоёр тоглогч өөр төхөөрөмж, өөр браузер дээр нэг room code ашиглана.
          </p>
        </div>
      ) : (
        <>
          <div className="arena-room">
            <strong>ROOM: {room}</strong>
            <button onClick={() => navigator.clipboard?.writeText(room)}>
              COPY CODE
            </button>
            <span>{data?.status?.toUpperCase()}</span>
          </div>
          <div className="tank-score">
            <div>
              PLAYER 1 · {data?.p1?.name || "—"}{" "}
              <strong>{data?.game?.p1?.hp ?? 3} HP</strong>
            </div>
            <div>
              PLAYER 2 · {data?.p2?.name || "WAITING..."}{" "}
              <strong>{data?.game?.p2?.hp ?? 3} HP</strong>
            </div>
          </div>
          <canvas
            ref={canvas}
            width={W}
            height={H}
            className="tank-canvas"
            aria-label="Online tank arena"
          />
          {data?.status === "waiting" && (
            <div className="arena-lobby">
              <h3>WAITING ROOM</h3>
              <p>
                Player 1: {data.p1?.name} —{" "}
                {data.p1?.ready ? "READY" : "NOT READY"}
              </p>
              <p>
                Player 2: {data.p2?.name || "Хүлээж байна..."} —{" "}
                {data.p2?.ready ? "READY" : "NOT READY"}
              </p>
              <button onClick={ready} disabled={!slot}>
                {data[slot]?.ready ? "CANCEL READY" : "I AM READY"}
              </button>
              {slot === "p1" && (
                <button
                  onClick={start}
                  disabled={!data.p1?.ready || !data.p2?.ready}
                >
                  START MATCH
                </button>
              )}
            </div>
          )}
          {data?.status === "finished" && (
            <div className="tank-result">
              {data.game?.winner === slot ? "🏆 ЯЛЛАА!" : "ЯЛАГДЛАА"}{" "}
              {slot === "p1" && <button onClick={rematch}>REMATCH</button>}
            </div>
          )}
          <div className="tank-panel">
            <div>
              <small>VOICE SYSTEM · {slot?.toUpperCase()}</small>
              <h3>{voiceStatus}</h3>
              <p>
                Last command: <b>{lastCommand}</b> · Network write:{" "}
                {latency === null ? "—" : `${latency} ms`}
              </p>
            </div>
            <button
              className="voice-button"
              onClick={() => setSetup((v) => !v)}
            >
              🎙 {setup ? "HIDE VOICE SETUP" : "VOICE SETUP / START"}
            </button>
          </div>
          <div className="tank-commands">
            {["Урагшаа", "Эргэлд", "Галла"].map((w) => (
              <button
                key={w}
                disabled={data?.status !== "playing"}
                onClick={() => doCommand(w)}
              >
                {w}
              </button>
            ))}
          </div>
          {setup && (
            <VoiceSetup
              onCommand={(w) => {
                setVoiceStatus("Streaming: " + w);
                commandRef.current(w);
              }}
              onClose={() => setSetup(false)}
            />
          )}
          <p className="tank-note">
            W — богино урагшлах, D — тасралтгүй эргэх, SPACE — гал. Тоглоом
            эхлэхэд танк автоматаар эргэлдэнэ. Host (Player 1) нь мөргөлдөөн,
            HP, ялагчийг тооцоолно. Cloud Firestore prototype тул өндөр
            давтамжтай real-time server биш.
          </p>
        </>
      )}
      {error && <p className="arena-error">{error}</p>}
    </main>
  );
}
