import { useEffect, useRef, useState } from "react";
import "./TankGame.css";
import { startTankVoice } from "../utils/tankVoice";
const W = 900,
  H = 520;
const walls = [
  { x: 205, y: 95, w: 90, h: 75 },
  { x: 570, y: 330, w: 100, h: 70 },
  { x: 395, y: 210, w: 95, h: 90 },
];
const fresh = () => ({
  player: { x: 120, y: 260, a: 0, hp: 100 },
  enemy: { x: 780, y: 260, a: Math.PI, hp: 100 },
  bullets: [],
  mode: "stop",
  turn: 0,
  won: null,
});
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const hitWall = (x, y, r = 19) =>
  walls.some(
    (w) => x + r > w.x && x - r < w.x + w.w && y + r > w.y && y - r < w.y + w.h,
  );
function tank(ctx, t, color) {
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.rotate(t.a);
  ctx.fillStyle = "#090f19";
  ctx.fillRect(-20, -20, 40, 9);
  ctx.fillRect(-20, 11, 40, 9);
  ctx.fillStyle = color;
  ctx.fillRect(-17, -15, 34, 30);
  ctx.fillStyle = "#0c1523";
  ctx.fillRect(0, -5, 29, 10);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
export default function TankGame() {
  const canvas = useRef(null),
    state = useRef(fresh()),
    command = useRef(() => {}),
    recognition = useRef(null),
    listen = useRef(false);
  const [metrics, setMetrics] = useState(null);
  const [mode, setMode] = useState("Бэлэн"),
    [status, setStatus] = useState("Микрофон идэвхгүй"),
    [hp, setHp] = useState([100, 100]),
    [finished, setFinished] = useState(null),
    [active, setActive] = useState(false);
  const issue = (word) => {
    const s = state.current;
    if (s.won) return;
    const v = word.toLowerCase().trim();
    if (v.includes("урагш")) {
      s.mode = "forward";
      setMode("Урагшаа");
    } else if (
      v.includes("баруун") ||
      v.includes("эргэл") ||
      v.includes("эрэг")
    ) {
      s.mode = "spin";
      setMode("Баруун");
    } else if (v.includes("гал") || v.includes("бууд")) {
      shoot();
      setStatus("Команд: " + word);
      return;
    } else return;
    setStatus("Команд: " + word);
  };
  const shoot = () => {
    const s = state.current,
      p = s.player,
      now = performance.now();
    if (s.won || (s.lastShot != null && now - s.lastShot < 350)) return;
    s.lastShot = now;
    s.bullets.push({
      x: p.x + Math.cos(p.a) * 30,
      y: p.y + Math.sin(p.a) * 30,
      a: p.a,
      owner: "player",
    });
  };
  command.current = issue;
  useEffect(() => {
    const ctx = canvas.current.getContext("2d");
    let frame,
      last = performance.now();
    const draw = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const s = state.current,
        p = s.player,
        e = s.enemy;
      if (!s.won) {
        const speed = 140 * dt,
          rot = 2.1 * dt;
        if (s.mode === "spin") p.a += rot;
        let dir = s.mode === "forward" ? 1 : 0;
        if (dir) {
          const x = clamp(p.x + Math.cos(p.a) * speed * dir, 23, W - 23),
            y = clamp(p.y + Math.sin(p.a) * speed * dir, 23, H - 23);
          if (!hitWall(x, y)) {
            p.x = x;
            p.y = y;
          }
        }
        s.turn += dt;
        e.a = Math.atan2(p.y - e.y, p.x - e.x);
        if (s.turn > 1.6) {
          s.turn = 0;
          s.bullets.push({
            x: e.x + Math.cos(e.a) * 30,
            y: e.y + Math.sin(e.a) * 30,
            a: e.a,
            owner: "enemy",
          });
        }
        s.bullets = s.bullets.filter((b) => {
          b.x += Math.cos(b.a) * 290 * dt;
          b.y += Math.sin(b.a) * 290 * dt;
          if (b.x < 0 || b.x > W || b.y < 0 || b.y > H || hitWall(b.x, b.y, 3))
            return false;
          const target = b.owner === "player" ? e : p;
          if (Math.hypot(b.x - target.x, b.y - target.y) < 20) {
            target.hp = Math.max(0, target.hp - 10);
            setHp([p.hp, e.hp]);
            if (target.hp === 0) {
              s.won = b.owner;
              setFinished(b.owner === "player" ? "ЯЛЛАА!" : "ЯЛАГДЛАА");
              s.mode = "stop";
            }
            return false;
          }
          return true;
        });
      }
      ctx.fillStyle = "#0d1725";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "#26374b";
      ctx.lineWidth = 1;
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
      walls.forEach((w) => {
        ctx.fillStyle = "#334155";
        ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.strokeStyle = "#6a7c92";
        ctx.strokeRect(w.x, w.y, w.w, w.h);
      });
      tank(ctx, p, "#a8f36b");
      tank(ctx, e, "#ff6575");
      s.bullets.forEach((b) => {
        ctx.fillStyle = b.owner === "player" ? "#d8ff91" : "#ffb48a";
        ctx.beginPath();
        ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
        ctx.fill();
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const keys = {
      w: "Урагшаа",
      ArrowUp: "Урагшаа",
      d: "Баруун",
      ArrowRight: "Баруун",
      " ": "Галаа",
    };
    const down = (e) => {
      if (keys[e.key]) {
        e.preventDefault();
        if (!e.repeat) command.current(keys[e.key]);
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  const stopVoice = () => {
    listen.current = false;
    recognition.current?.();
    recognition.current = null;
    setActive(false);
    state.current.mode = "stop";
    setMode("Бэлэн");
    setStatus("Микрофон зогссон");
  };
  const startVoice = async () => {
    if (listen.current) return;
    listen.current = true;
    setActive(true);
    setStatus("CNN model ачаалж байна...");
    try {
      const stop = await startTankVoice({
        onCommand: (word) => {
          if (listen.current && (word === "Урагшаа" || word === "Баруун"))
            command.current(word);
        },
        onMetrics: (m) => {
          if (listen.current) setMetrics(m);
        },
        onError: (e) => {
          if (listen.current) {
            stopVoice();
            setStatus(String(e));
          }
        },
      });
      if (!listen.current) {
        stop();
        return;
      }
      recognition.current = stop;
      setStatus("CNN сонсож байна...");
    } catch (e) {
      stopVoice();
      setStatus(String(e));
    }
  };
  useEffect(
    () => () => {
      listen.current = false;
      recognition.current?.();
    },
    [],
  );
  const reset = () => {
    state.current = fresh();
    setHp([100, 100]);
    setFinished(null);
    setMode("Бэлэн");
  };
  return (
    <main className="tank-page">
      <header className="tank-header">
        <a href="/">← BACK TO LOBBY</a>
        <span>VOICE BATTLE / MODE 02</span>
        <strong>MINI TANK BATTLE</strong>
      </header>
      <div className="tank-heading">
        <div>
          <small>TACTICAL ACTION / LOCAL DEMO</small>
          <h1>ТАНКИЙН ТУЛААН</h1>
          <p>Дуу хоолойгоор хөдөлж, SPACE эсвэл ГАЛЛА товчоор бууд.</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a className="tank-reset" href="/tank/online">
            ⚔ ONLINE MULTIPLAYER
          </a>
          <button className="tank-reset" onClick={reset}>
            ↻ RESTART
          </button>
        </div>
      </div>
      <div className="tank-score">
        <div>
          PLAYER 01 <strong>{hp[0]} HP</strong>
        </div>
        <div>
          ENEMY AI <strong>{hp[1]} HP</strong>
        </div>
      </div>
      <canvas
        ref={canvas}
        width={W}
        height={H}
        className="tank-canvas"
        aria-label="Tank battle arena"
      />
      {finished && (
        <div className="tank-result">
          {finished} <button onClick={reset}>ДАХИН ТОГЛОХ</button>
        </div>
      )}
      <div className="tank-panel">
        <div>
          <small>LOCAL CNN / TENSORFLOW.JS</small>
          <h3>{status}</h3>
          <p>
            {metrics &&
              `AI: ${metrics.label === "fire" ? "ignored" : metrics.label} · ${(metrics.confidence * 100).toFixed(1)}% · inference ${metrics.ms.toFixed(1)} ms`}
          </p>
          <p>
            Одоогийн төлөв: <b>{mode}</b>
          </p>
        </div>
        <button
          className={"voice-button " + (active ? "is-listening" : "")}
          onClick={active ? stopVoice : startVoice}
        >
          {active ? "■ STOP MICROPHONE" : "🎙 START VOICE"}
        </button>
      </div>
      <div className="tank-commands">
        <button
          onClick={() => {
            state.current.mode = "stop";
            setMode("Бэлэн");
          }}
        >
          ЗОГС
        </button>
        {["Урагшаа", "Баруун", "Галаа"].map((x) => (
          <button key={x} onClick={() => issue(x)}>
            {x === "Галаа" ? "ГАЛЛА (SPACE)" : x}
          </button>
        ))}
      </div>
      <p className="tank-note">
        Keyboard: W — урагшаа, D — тасралтгүй эргэлд, SPACE — гал. Товчлуурын
        командуудыг мөн дарж туршиж болно. Энэ нь AI дайсантай local demo;
        Firebase multiplayer хараахан нэмээгүй.
      </p>
    </main>
  );
}
