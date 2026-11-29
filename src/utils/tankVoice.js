import * as tf from "@tensorflow/tfjs";
const base = import.meta.env.BASE_URL + "models/tank/";
async function json(name) {
  const r = await fetch(base + name);
  if (!r.ok) throw Error(name + " load failed");
  return r.json();
}
export async function startTankVoice({ onCommand, onMetrics, onError }) {
  const [spec, labels, config] = await Promise.all([
    json("model.json"),
    json("labels.json"),
    json("config.json"),
  ]);
  await tf.ready();
  // Rebuild the exact trained architecture; bypass Keras 3 serialization incompatibilities.
  const model = tf.sequential();
  for (const layer of spec.modelTopology.model_config.config.layers) {
    const c = layer.config;
    if (layer.class_name === "InputLayer") continue;
    if (layer.class_name === "Conv1D")
      model.add(
        tf.layers.conv1d({
          name: c.name,
          ...(model.layers.length === 0
            ? { inputShape: [config.windowSamples, 1] }
            : {}),
          filters: c.filters,
          kernelSize: c.kernel_size[0],
          strides: c.strides[0],
          padding: c.padding,
          activation: c.activation,
          useBias: c.use_bias,
        }),
      );
    else if (layer.class_name === "MaxPooling1D")
      model.add(
        tf.layers.maxPooling1d({
          poolSize: c.pool_size[0],
          strides: c.strides[0],
          padding: c.padding,
        }),
      );
    else if (layer.class_name === "GlobalAveragePooling1D")
      model.add(tf.layers.globalAveragePooling1d({}));
    else if (layer.class_name === "Dense")
      model.add(
        tf.layers.dense({
          name: c.name,
          units: c.units,
          activation: c.activation,
          useBias: c.use_bias,
        }),
      );
    else throw Error("Unsupported layer " + layer.class_name);
  }
  let stream,
    ctx,
    node,
    source,
    timer,
    closed = false,
    busy = false;
  const stop = () => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    node?.disconnect();
    source?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close();
    if (!busy) model.dispose();
  };
  try {
    const group = spec.weightsManifest[0];
    const r = await fetch(base + group.paths[0]);
    if (!r.ok) throw Error("Weights load failed");
    const raw = await r.arrayBuffer();
    const decoded = tf.io.decodeWeights(raw, group.weights);
    try {
      model.setWeights(group.weights.map((w) => decoded[w.name]));
    } finally {
      Object.values(decoded).forEach((t) => t.dispose());
    }
    tf.tidy(() => model.predict(tf.zeros([1, config.windowSamples, 1])));
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    ctx = new AudioContext();
    await ctx.audioWorklet.addModule(
      import.meta.env.BASE_URL + "tankCapture.js",
    );
    await ctx.resume();
    source = ctx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(ctx, "tank-capture");
    source.connect(node);
    node.connect(ctx.destination);
    const ring = new Float32Array(config.windowSamples);
    let pos = 0,
      count = 0,
      phase = 0,
      sum = 0,
      n = 0,
      last = "",
      quiet = 0;
    node.port.onmessage = ({ data }) => {
      for (const x of data) {
        sum += x;
        n++;
        phase += config.sampleRate;
        if (phase >= ctx.sampleRate) {
          phase -= ctx.sampleRate;
          ring[pos] = sum / n;
          pos = (pos + 1) % ring.length;
          count++;
          sum = 0;
          n = 0;
        }
      }
    };
    timer = setInterval(async () => {
      if (closed || busy || count < ring.length) return;
      busy = true;
      let output;
      try {
        const x = new Float32Array(ring.length);
        x.set(ring.subarray(pos));
        x.set(ring.subarray(0, pos), ring.length - pos);
        const t = performance.now();
        output = tf.tidy(() => model.predict(tf.tensor3d(x, [1, x.length, 1])));
        const scores = await output.data();
        if (closed) return;
        const ms = performance.now() - t;
        let i = 0;
        for (let j = 1; j < scores.length; j++)
          if (scores[j] > scores[i]) i = j;
        const confidence = scores[i],
          label = labels[i];
        onMetrics({ label, confidence, ms });
        if (
          (label !== "forward" && label !== "rotate") ||
          confidence < config.threshold
        ) {
          if (++quiet >= 3) last = "";
          return;
        }
        quiet = 0;
        if (label === last) return;
        last = label;
        const words = { forward: "Урагшаа", rotate: "Баруун" };
        if (words[label]) onCommand(words[label]);
      } catch (e) {
        stop();
        onError(e);
      } finally {
        output?.dispose();
        busy = false;
        if (closed) model.dispose();
      }
    }, config.hopMs);
    return stop;
  } catch (e) {
    stop();
    throw e;
  }
}
