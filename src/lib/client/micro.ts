// Micro commun à la dictée et à la conversation : trames de 20 ms à 16 kHz (Float32), niveau sonore, et WAV.
export const TAUX = 16000;

export type Micro = {
  ctx: AudioContext;
  fermer: () => void;
};

export function erreurMicro(e: unknown): string {
  const nom = (e as DOMException)?.name;
  if (nom === 'NotAllowedError') return 'Le micro est refusé : autorise-le pour ce site (icône du cadenas dans la barre d’adresse ; sur iPhone : Réglages ▸ Safari ▸ Micro).';
  if (nom === 'NotFoundError') return 'Aucun micro disponible.';
  return `Le micro n’a pas pu démarrer (${nom ?? (e as Error)?.message ?? e}).`;
}

export const microPossible = () =>
  typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined';

/** Ouvre le micro (annulation d'écho activée) et appelle surTrame toutes les 20 ms. */
export async function ouvrirMicro(surTrame: (t: Float32Array, rms: number) => void, ctx?: AudioContext): Promise<Micro> {
  const flux = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
  });
  const propre = !ctx;
  const c = ctx ?? new AudioContext();
  try {
    if (c.state === 'suspended') await c.resume();
    await c.audioWorklet.addModule('/micro-worklet.js');
    const src = c.createMediaStreamSource(flux);
    const noeud = new AudioWorkletNode(c, 'capture-16k');
    noeud.port.onmessage = (ev) => {
      const t = ev.data as Float32Array;
      let s = 0;
      for (let i = 0; i < t.length; i++) s += t[i] * t[i];
      surTrame(t, Math.sqrt(s / t.length));
    };
    src.connect(noeud);
    // Le nœud doit être relié à la sortie pour tourner partout : on passe par un gain nul.
    const muet = c.createGain();
    muet.gain.value = 0;
    noeud.connect(muet).connect(c.destination);
    return {
      ctx: c,
      fermer() {
        noeud.port.onmessage = null;
        try {
          src.disconnect();
          noeud.disconnect();
          muet.disconnect();
        } catch {
          /* déjà déconnecté */
        }
        flux.getTracks().forEach((t) => t.stop());
        if (propre) c.close().catch(() => {});
      }
    };
  } catch (e) {
    flux.getTracks().forEach((t) => t.stop());
    if (propre) c.close().catch(() => {});
    throw e;
  }
}

/** Assemble des trames en un WAV 16 bits mono à 16 kHz. */
export function enWav(trames: Float32Array[]): Blob {
  const n = trames.reduce((s, t) => s + t.length, 0);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const ecrire = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  ecrire(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  ecrire(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, TAUX, true);
  v.setUint32(28, TAUX * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ecrire(36, 'data');
  v.setUint32(40, n * 2, true);
  let o = 44;
  for (const t of trames)
    for (let i = 0; i < t.length; i++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, t[i])) * 0x7fff, true);
  return new Blob([buf], { type: 'audio/wav' });
}

export async function transcrireWav(wav: Blob, signal?: AbortSignal): Promise<string> {
  const rep = await fetch('/api/dictee', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav, signal });
  if (!rep.ok) throw new Error((await rep.json().catch(() => ({}))).message ?? `HTTP ${rep.status}`);
  return ((await rep.json()) as { texte: string }).texte ?? '';
}
