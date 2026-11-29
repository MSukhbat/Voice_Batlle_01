import { useEffect, useRef, useState } from "react";
import {
  WORDS,
  loadProfile,
  saveProfile,
  extractFeatures,
  matchCommand,
} from "../utils/localVoice";
import "./VoiceSetup.css";
const count = (p) => WORDS.reduce((s, w) => s + (p[w]?.length || 0), 0);
export default function VoiceSetup({ onCommand, onClose }) {
  const [profile, setProfile] = useState(loadProfile),
    [selected, setSelected] = useState(WORDS[0]),
    [status, setStatus] = useState("Команд бүрийг 3 удаа бичүүлнэ."),
    [running, setRunning] = useState(false),
    [level, setLevel] = useState(0);
  const session = useRef(null),
    active = useRef(false),
    profileRef = useRef(profile),
    commandRef = useRef(onCommand),
    last = useRef({ word: "", time: 0 });
  profileRef.current = profile;
  commandRef.current = onCommand;
  const stop = () => {
    active.current = false;
    const s = session.current;
    session.current = null;
    if (s) {
      clearInterval(s.timer);
      s.worker?.terminate();
      try {
        s.node?.disconnect();
      } catch {}
      try {
        if (s.rec?.state === "recording") s.rec.stop();
      } catch {}
      s.stream.getTracks().forEach((t) => t.stop());
      s.ctx.close().catch(() => {});
    }
    setRunning(false);
    setLevel(0);
  };
  useEffect(() => () => stop(), []);
  const startStreaming = async () => {
    if (active.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      const ctx = new AudioContext();
      await ctx.resume();
      await ctx.audioWorklet.addModule(
        new URL("../utils/voice-worklet.js", import.meta.url),
      );
      const worker = new Worker(
        new URL("../utils/voice-worker.js", import.meta.url),
        { type: "module" },
      );
      const source = ctx.createMediaStreamSource(stream),
        node = new AudioWorkletNode(ctx, "voice-frames");
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination);
      worker.postMessage({
        type: "init",
        profile: profileRef.current,
        rate: ctx.sampleRate,
      });
      worker.onmessage = ({ data }) => {
        if (data.type === "command") {
          const now = performance.now();
          if (
            data.word !== last.current.word ||
            now - last.current.time > 650
          ) {
            last.current = { word: data.word, time: now };
            commandRef.current(data.word);
          }
          setStatus(`Streaming: ${data.word} · score ${data.score.toFixed(2)}`);
        }
      };
      node.port.onmessage = ({ data }) => {
        if (active.current)
          worker.postMessage({ type: "audio", samples: data.buffer }, [
            data.buffer,
          ]);
      };
      session.current = { stream, ctx, worker, node, rec: null, timer: null };
      active.current = true;
      setRunning(true);
      setStatus("STREAMING: командыг сонсож байна...");
    } catch (e) {
      setStatus("Streaming алдаа: " + e.message);
      stop();
    }
  };
  const capture = async (training = false) => {
    if (active.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume();
      const source = ctx.createMediaStreamSource(stream),
        analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const data = new Float32Array(analyser.fftSize),
        s = {
          stream,
          ctx,
          rec: null,
          timer: null,
          noise: 0.008,
          started: 0,
          quiet: 0,
          training,
        };
      session.current = s;
      active.current = true;
      setRunning(true);
      setStatus(
        training
          ? `“${selected}” гэж нэг удаа хэлнэ үү`
          : "Команд сонсож байна...",
      );
      let busy = false;
      const finish = () => {
        if (!s.rec || s.rec.state !== "recording") return;
        busy = true;
        s.rec.stop();
        s.rec = null;
      };
      const startRecording = () => {
        const parts = [],
          rec = new MediaRecorder(stream);
        s.rec = rec;
        s.started = performance.now();
        s.quiet = 0;
        rec.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data);
        };
        rec.onstop = async () => {
          if (!parts.length || !active.current) return;
          try {
            const features = await extractFeatures(
              new Blob(parts, { type: rec.mimeType }),
            );
            if (!features) {
              setStatus("Дуу хэт богино эсвэл сул байна. Дахин хэлнэ үү.");
              return;
            }
            if (training) {
              const next = {
                ...profileRef.current,
                [selected]: [
                  ...(profileRef.current[selected] || []).slice(-2),
                  features,
                ],
              };
              saveProfile(next);
              setProfile(next);
              setStatus(
                `“${selected}” бичигдлээ (${next[selected].length}/3).`,
              );
              stop();
            } else {
              const result = matchCommand(features, profileRef.current);
              if (result.word) {
                const now = performance.now();
                if (
                  result.word !== last.current.word ||
                  now - last.current.time > 650
                ) {
                  last.current = { word: result.word, time: now };
                  commandRef.current(result.word);
                }
                setStatus(
                  `Танигдсан: ${result.word} · score ${result.score.toFixed(2)}`,
                );
              } else setStatus("Команд тодорхойгүй — дахин хэлнэ үү.");
            }
          } catch (e) {
            setStatus("Аудио боловсруулахад алдаа: " + e.message);
          } finally {
            busy = false;
          }
        };
        rec.start();
      };
      s.timer = setInterval(() => {
        if (!active.current || session.current !== s) return;
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (const x of data) sum += x * x;
        const rms = Math.sqrt(sum / data.length);
        setLevel(Math.min(100, Math.round(rms * 1000)));
        if (!s.rec && !busy) {
          s.noise = 0.98 * s.noise + 0.02 * Math.min(rms, 0.02);
          if (rms > Math.max(0.017, s.noise * 2.6)) startRecording();
        } else if (s.rec) {
          const now = performance.now();
          if (rms < Math.max(0.012, s.noise * 1.6)) s.quiet += 40;
          else s.quiet = 0;
          if (
            (s.quiet > 300 && now - s.started > 300) ||
            now - s.started > 2100
          )
            finish();
        }
      }, 40);
    } catch (e) {
      setStatus("Микрофон ашиглах боломжгүй: " + e.message);
      stop();
    }
  };
  const ready = WORDS.every((w) => (profile[w]?.length || 0) >= 3);
  return (
    <section className="voice-setup">
      <div className="voice-setup-head">
        <div>
          <small>LOCAL VOICE / EXPERIMENTAL</small>
          <h2>VOICE SETUP</h2>
          <p>
            Өөрийн хоолойгоор команд бүрийг 3 удаа бичүүлнэ. Бичлэгээс гаргасан
            загвар зөвхөн энэ браузерт хадгалагдана.
          </p>
        </div>
        <button
          onClick={() => {
            stop();
            onClose();
          }}
        >
          ✕ CLOSE
        </button>
      </div>
      <div className="voice-progress">
        <span>Бэлтгэсэн жишээ: {count(profile)}/9</span>
        <span>{ready ? "READY" : "TRAINING"}</span>
      </div>
      <div className="voice-words">
        {WORDS.map((w) => (
          <button
            key={w}
            className={w === selected ? "selected" : ""}
            onClick={() => setSelected(w)}
            disabled={running}
          >
            {w} <small>{profile[w]?.length || 0}/3</small>
          </button>
        ))}
      </div>
      <div className="voice-record">
        <strong>“{selected}”</strong>
        <div className="voice-meter">
          <div style={{ width: level + "%" }} />
        </div>
        <p>{status}</p>
        <button
          disabled={running || (profile[selected]?.length || 0) >= 3}
          onClick={() => capture(true)}
        >
          🎙 {running ? "СОНСОЖ БАЙНА..." : "БИЧЛЭГ ЭХЛҮҮЛЭХ"}
        </button>
        {running && <button onClick={stop}>■ ЗОГСООХ</button>}
      </div>
      <div className="voice-actions">
        <button disabled={!ready || running} onClick={startStreaming}>
          ▶ STREAMING VOICE CONTROL
        </button>
        <button onClick={stop} disabled={!running}>
          ■ STOP
        </button>
        <button
          onClick={() => {
            stop();
            saveProfile({});
            setProfile({});
            setStatus("Voice profile цэвэрлэгдлээ");
          }}
        >
          RESET PROFILE
        </button>
      </div>
      <p className="voice-warning">
        Streaming prototype: жижиг audio template matcher тул ижил төстэй үг,
        шуугиан, өөр микрофон дээр буруу таних боломжтой. Монгол хэлний
        урьдчилан сурсан AI загвар биш. Микрофон зогсоох товч болон keyboard-ийг
        нөөц удирдлага болгон ашиглаарай.
      </p>
    </section>
  );
}
