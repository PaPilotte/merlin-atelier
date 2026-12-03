// Capture du micro pour l'Atelier : rééchantillonne à 16 kHz et envoie des trames de 20 ms (320 échantillons).
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pas = sampleRate / 16000;
    this.pos = 0;
    this.trame = new Float32Array(320);
    this.n = 0;
    this.prec = 0;
  }
  process(entrees) {
    const x = entrees[0] && entrees[0][0];
    if (!x) return true;
    // interpolation linéaire entre l'échantillon précédent et le bloc courant
    while (this.pos < x.length) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const a = i === 0 ? this.prec : x[i - 1];
      const b = x[i];
      this.trame[this.n++] = a + (b - a) * f;
      if (this.n === 320) {
        this.port.postMessage(this.trame, [this.trame.buffer]);
        this.trame = new Float32Array(320);
        this.n = 0;
      }
      this.pos += this.pas;
    }
    this.pos -= x.length;
    this.prec = x[x.length - 1];
    return true;
  }
}
registerProcessor('capture-16k', Capture);
