// Cart audio out: each tick's 48 kHz stereo frames into a queue, read a little faster or slower
// (at most 1%) to hold it near TARGET, as crates/pc-host/src/speaker.rs does through SDL3.

const TARGET = 2400;
const MAX_OFF = 0.01;
const CAPACITY = 48000;

class GodcartAudio extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.rate = options.processorOptions.sourceRate / sampleRate;
    this.left = new Float32Array(CAPACITY);
    this.right = new Float32Array(CAPACITY);
    this.read = 0;
    this.write = 0;
    this.pos = 0;
    this.started = false;
    this.port.onmessage = (e) => {
      if (e.data === "flush") {
        this.read = this.write;
        this.pos = 0;
        this.started = false;
        return;
      }
      const lr = e.data;
      for (let i = 0; i + 1 < lr.length; i += 2) {
        if (this.queued() >= CAPACITY - 1) this.read = (this.read + 1) % CAPACITY;
        this.left[this.write] = lr[i] / 32768;
        this.right[this.write] = lr[i + 1] / 32768;
        this.write = (this.write + 1) % CAPACITY;
      }
    };
  }

  queued() {
    return (this.write - this.read + CAPACITY) % CAPACITY;
  }

  process(_inputs, outputs) {
    const [l, r] = outputs[0];
    let queued = this.queued();
    if (!this.started && queued >= TARGET) this.started = true;
    const off = Math.max(-MAX_OFF, Math.min(MAX_OFF, ((queued - TARGET) * 2) / 65536));
    const step = this.rate * (1 + off);
    for (let i = 0; i < l.length; i++) {
      if (!this.started || queued < 2) {
        l[i] = 0;
        r[i] = 0;
        this.started = false;
        continue;
      }
      const a = this.read;
      const b = (a + 1) % CAPACITY;
      const f = this.pos;
      l[i] = this.left[a] + (this.left[b] - this.left[a]) * f;
      r[i] = this.right[a] + (this.right[b] - this.right[a]) * f;
      this.pos += step;
      const whole = Math.floor(this.pos);
      this.pos -= whole;
      this.read = (this.read + whole) % CAPACITY;
      queued -= whole;
    }
    return true;
  }
}

registerProcessor("godcart-audio", GodcartAudio);
