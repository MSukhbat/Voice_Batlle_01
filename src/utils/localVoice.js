// Experimental speaker-dependent template matching. Not a pretrained Mongolian ASR model.
export const WORDS = ["Урагшаа", "Эргэлд", "Галла"];
export const PROFILE_KEY = "voice-tank-local-v2";
export function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
    return p && typeof p === "object" ? p : {};
  } catch {
    return {};
  }
}
export function saveProfile(p) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
}
function fftBands(samples, start, size = 512) {
  const bands = new Array(16).fill(0),
    re = new Float32Array(size),
    im = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = samples[start + i] || 0;
    re[i] = x * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  // In-place radix-2 FFT
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
    }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const angle = (-2 * Math.PI) / len,
      wr = Math.cos(angle),
      wi = Math.sin(angle);
    for (let i = 0; i < size; i += len) {
      let r = 1,
        imw = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j,
          b = a + len / 2,
          tr = r * re[b] - imw * im[b],
          ti = r * im[b] + imw * re[b];
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = r * wr - imw * wi;
        imw = r * wi + imw * wr;
        r = nr;
      }
    }
  }
  // Log-frequency-ish bands; discard DC
  for (let k = 2; k < 256; k++) {
    const band = Math.min(15, Math.floor((Math.log2(k / 2) / 7) * 16));
    bands[band] += re[k] * re[k] + im[k] * im[k];
  }
  const logs = bands.map((v) => Math.log(1 + v));
  const avg = logs.reduce((a, b) => a + b, 0) / 16;
  const norm = Math.hypot(...logs.map((v) => v - avg)) || 1;
  return logs.map((v) => (v - avg) / norm);
}
export async function extractFeatures(blob) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    return extractPCM(audio.getChannelData(0), audio.sampleRate);
  } finally {
    await ctx.close();
  }
}
function distance(a, b) {
  let s = 0;
  for (let i = 0; i < 16; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}
function dtw(a, b) {
  const m = b.length,
    prev = new Float64Array(m + 1).fill(Infinity),
    curr = new Float64Array(m + 1);
  prev[0] = 0;
  for (let i = 1; i <= a.length; i++) {
    curr.fill(Infinity);
    for (let j = 1; j <= m; j++)
      curr[j] =
        distance(a[i - 1], b[j - 1]) +
        Math.min(prev[j], curr[j - 1], prev[j - 1]);
    prev.set(curr);
  }
  return prev[m] / (a.length + m);
}
export function matchCommand(features, profile) {
  const ranks = WORDS.map((word) => ({
    word,
    score: Math.min(
      ...(profile[word] || []).map((t) => dtw(features, t)),
      Infinity,
    ),
  })).sort((a, b) => a.score - b.score);
  const best = ranks[0],
    second = ranks[1];
  // Conservative rejection: thresholds must be calibrated for the user's microphone.
  if (
    !Number.isFinite(best.score) ||
    best.score > 0.42 ||
    second.score - best.score < 0.025
  )
    return { word: null, score: best.score, reason: "Тодорхойгүй команд" };
  return { word: best.word, score: best.score };
}

export function extractPCM(src, rate) {
  // Resample to 16 kHz using linear interpolation
  const n = Math.floor((src.length * 16000) / rate),
    pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const at = (i * rate) / 16000,
      j = Math.floor(at),
      t = at - j;
    pcm[i] = (src[j] || 0) * (1 - t) + (src[j + 1] || 0) * t;
  }
  const hop = 160,
    win = 512,
    frames = [];
  for (let i = 0; i + win < pcm.length; i += hop) {
    let power = 0;
    for (let j = i; j < i + win; j++) power += pcm[j] * pcm[j];
    frames.push({ power: Math.sqrt(power / win), offset: i });
  }
  if (!frames.length) return null;
  const peak = Math.max(...frames.map((f) => f.power));
  if (peak < 0.006) return null;
  const threshold = Math.max(0.005, peak * 0.13);
  let first = frames.findIndex((f) => f.power > threshold),
    last = frames.length - 1;
  while (last > first && frames[last].power <= threshold) last--;
  if (first < 0 || last - first < 9) return null;
  const output = [];
  const count = Math.min(55, last - first + 1);
  for (let i = 0; i < count; i++) {
    const index = Math.round(
      first + ((last - first) * i) / Math.max(1, count - 1),
    );
    output.push(fftBands(pcm, frames[index].offset));
  }
  return output;
}
