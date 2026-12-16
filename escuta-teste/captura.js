// Junta o audio do microfone em blocos. So' memoria.
class Captura extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(3900); this.n = 0; }
  process(entradas) {
    const c = entradas[0][0];
    if (c) for (let i = 0; i < c.length; i++) {
      this.b[this.n++] = c[i];
      if (this.n === this.b.length) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(3900); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("captura", Captura);
