// The sandbox in a page: web_host.wasm (crates/web-host) ticked at 120 Hz from requestAnimationFrame,
// drawn on a 256x224 canvas, with keyboard, gamepads and cart audio. Pacing mirrors
// crates/pc-host/src/pacing.rs, keys and buttons crates/pc-host/src/input.rs.

const TICK_HZ = 120;
const MAX_CATCH_UP = 8;
const WIDTH = 256;
const HEIGHT = 224;

// game_kit::input::pad
const PAD = {
  B: 1 << 15, Y: 1 << 14, SELECT: 1 << 13, START: 1 << 12,
  UP: 1 << 11, DOWN: 1 << 10, LEFT: 1 << 9, RIGHT: 1 << 8,
  A: 1 << 7, X: 1 << 6, L: 1 << 5, R: 1 << 4,
};

const KEYS = {
  KeyW: PAD.UP, KeyA: PAD.LEFT, KeyS: PAD.DOWN, KeyD: PAD.RIGHT,
  ArrowUp: PAD.UP, ArrowLeft: PAD.LEFT, ArrowDown: PAD.DOWN, ArrowRight: PAD.RIGHT,
  KeyJ: PAD.B, KeyK: PAD.A, KeyU: PAD.Y, KeyI: PAD.X, KeyO: PAD.L, KeyL: PAD.R,
  Enter: PAD.START, ShiftRight: PAD.SELECT,
};

// The Gamepad API's standard mapping, by position: bottom B, right A, left Y, top X
const BUTTONS = [
  [0, PAD.B], [1, PAD.A], [2, PAD.Y], [3, PAD.X], [4, PAD.L], [5, PAD.R],
  [8, PAD.SELECT], [9, PAD.START], [12, PAD.UP], [13, PAD.DOWN], [14, PAD.LEFT], [15, PAD.RIGHT],
];

function clean(p) {
  for (const both of [PAD.LEFT | PAD.RIGHT, PAD.UP | PAD.DOWN]) {
    if ((p & both) === both) p &= ~both;
  }
  return p;
}

function gamepadBits() {
  const pad = [...(navigator.getGamepads?.() ?? [])].find((g) => g && g.connected);
  if (!pad) return 0;
  let p = 0;
  for (const [i, bit] of BUTTONS) if (pad.buttons[i]?.pressed) p |= bit;
  const [x = 0, y = 0] = pad.axes;
  if (x <= -0.5) p |= PAD.LEFT;
  if (x >= 0.5) p |= PAD.RIGHT;
  if (y <= -0.5) p |= PAD.UP;
  if (y >= 0.5) p |= PAD.DOWN;
  return p;
}

async function openAudio(base) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || !window.AudioWorkletNode) return null;
  let ctx;
  try {
    ctx = new Ctx({ sampleRate: 48000, latencyHint: "interactive" });
  } catch {
    ctx = new Ctx({ latencyHint: "interactive" });
  }
  const loaded = ctx.audioWorklet.addModule(new URL("audio-worklet.js", base));
  const late = new Promise((_, no) => setTimeout(() => no(new Error("audio worklet timed out")), 4000));
  try {
    await Promise.race([loaded, late]);
  } catch (e) {
    ctx.close();
    throw e;
  }
  const node = new AudioWorkletNode(ctx, "godcart-audio", {
    numberOfInputs: 0,
    outputChannelCount: [2],
    processorOptions: { sourceRate: 48000 },
  });
  node.connect(ctx.destination);
  // Without a user gesture the promise stays pending: never wait on it
  ctx.resume();
  return { ctx, node };
}

export async function startGodcart({ canvas, base, seed }) {
  base = new URL(base ?? ".", document.baseURI);
  const [audio, wasm, pack] = await Promise.all([
    openAudio(base).catch((e) => {
      console.warn("godcart: no audio:", e);
      return null;
    }),
    WebAssembly.instantiateStreaming
      ? WebAssembly.instantiateStreaming(fetch(new URL("web_host.wasm", base)), {})
      : fetch(new URL("web_host.wasm", base)).then((r) => r.arrayBuffer()).then((b) => WebAssembly.instantiate(b, {})),
    fetch(new URL("game.gcap", base)).then((r) => {
      if (!r.ok) throw new Error(`game.gcap: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  const gc = wasm.instance.exports;
  const error = () => {
    const bytes = new Uint8Array(gc.memory.buffer, gc.gc_error(), gc.gc_error_len());
    return new TextDecoder().decode(bytes);
  };

  const at = gc.gc_alloc(pack.byteLength);
  new Uint8Array(gc.memory.buffer, at, pack.byteLength).set(new Uint8Array(pack));
  if (gc.gc_boot(at, pack.byteLength, seed ?? (Math.random() * 0xffffffff) >>> 0) !== 0) {
    throw new Error(error());
  }

  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g2d = canvas.getContext("2d");
  const image = g2d.createImageData(WIDTH, HEIGHT);
  const show = () => {
    if (gc.gc_show() !== 0) throw new Error(error());
    image.data.set(new Uint8Array(gc.memory.buffer, gc.gc_rgba(), WIDTH * HEIGHT * 4));
    g2d.putImageData(image, 0, 0);
  };
  show();

  let keys = 0;
  const down = (e) => {
    const bit = KEYS[e.code];
    if (bit === undefined) return;
    e.preventDefault();
    keys |= bit;
  };
  const up = (e) => {
    const bit = KEYS[e.code];
    if (bit === undefined) return;
    e.preventDefault();
    keys &= ~bit;
  };
  canvas.addEventListener("keydown", down);
  canvas.addEventListener("keyup", up);
  canvas.addEventListener("blur", () => { keys = 0; });

  const audioLen = gc.gc_audio_len();
  let last = null;
  let acc = 0;
  let running = true;
  let failure = null;
  const frame = (now) => {
    if (!running) return;
    try {
      if (last !== null) acc += ((now - last) / 1000) * TICK_HZ;
      last = now;
      let due = Math.floor(acc);
      acc -= due;
      if (due > MAX_CATCH_UP) due = MAX_CATCH_UP;
      const pad = clean(keys | gamepadBits());
      for (let i = 0; i < due; i++) {
        if (gc.gc_tick(pad) !== 0) throw new Error(error());
        if (audio) {
          const lr = new Int16Array(gc.memory.buffer, gc.gc_audio(), audioLen).slice();
          audio.node.port.postMessage(lr, [lr.buffer]);
        }
      }
      if (due > 0) show();
      requestAnimationFrame(frame);
    } catch (e) {
      failure = e;
      running = false;
      console.error(e);
    }
  };
  document.addEventListener("visibilitychange", () => {
    last = null;
    acc = 0;
    if (audio) audio.node.port.postMessage("flush");
  });
  requestAnimationFrame(frame);
  canvas.focus();

  return {
    audio: audio !== null,
    get failure() { return failure; },
    stop() {
      running = false;
      audio?.ctx.close();
    },
  };
}
