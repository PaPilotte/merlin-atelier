// Lecture à voix haute d'un message de Merlin (bouton « Écouter »), avec la voix choisie par Pat.
//
//   texte du message ─► phrases ─► regroupées en morceaux ≈ 300 caractères ─► /api/voix/parler (PCM en flux)
//   ─► tampons audio mis bout à bout dans un AudioContext.
//
// Le premier morceau est court (on entend Merlin presque tout de suite) ; pendant qu'un morceau se lit, le
// suivant est déjà demandé. Un seul message se lit à la fois : relancer ou toucher le même bouton arrête.
// L'AudioContext est créé et réveillé dans le geste de Pat (iPhone l'exige).
import { couperPhrases, pourLaVoix } from './conversation.ts';

export type EtatLecture = 'repos' | 'charge' | 'lit';

const PREMIER = 140; // premier morceau court : le son démarre vite
const SUIVANTS = 320;

/** Regroupe les phrases en morceaux d'au plus `max` caractères (une phrase trop longue reste seule). */
export function regrouper(phrases: string[], premier = PREMIER, suivants = SUIVANTS): string[] {
  const out: string[] = [];
  let cur = '';
  for (const p of phrases) {
    const max = out.length === 0 ? premier : suivants;
    if (cur && (cur + ' ' + p).length > max) {
      out.push(cur);
      cur = p;
    } else cur = cur ? cur + ' ' + p : p;
  }
  if (cur) out.push(cur);
  return out;
}

class Lecteur {
  id = $state<string | null>(null);
  etat = $state<EtatLecture>('repos');
  erreur = $state('');
  #ctx: AudioContext | null = null;
  #abort: AbortController | null = null;
  #sources: AudioBufferSourceNode[] = [];
  #jeton = 0;

  /** Lit `texte` (ou arrête si ce message se lit déjà). À appeler directement depuis un clic. */
  async lire(id: string, texte: string, voix: string) {
    if (this.id === id && this.etat !== 'repos') return this.arreter();
    this.arreter();
    const jeton = ++this.#jeton;
    this.erreur = '';
    const phrases = couperPhrases(texte.slice(0, 12000), true).phrases;
    const morceaux = regrouper(phrases);
    if (!morceaux.length) {
      this.erreur = 'Rien à lire dans ce message.';
      return;
    }
    this.id = id;
    this.etat = 'charge';
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (this.#ctx ??= new AC());
    try {
      await ctx.resume();
    } catch {
      /* le navigateur refusera plus bas si besoin */
    }
    const abort = (this.#abort = new AbortController());
    const demander = (i: number) =>
      fetch('/api/voix/parler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texte: morceaux[i], voix }),
        signal: abort.signal
      });
    let prochain = ctx.currentTime + 0.12;
    try {
      let attente: Promise<Response> | null = demander(0);
      for (let i = 0; i < morceaux.length; i++) {
        const rep = await attente!;
        if (jeton !== this.#jeton) return;
        if (!rep.ok || !rep.body) throw new Error(rep.status === 501 ? 'Le serveur vocal n’est pas configuré.' : `La voix de Merlin ne répond pas (${rep.status}).`);
        attente = i + 1 < morceaux.length ? demander(i + 1) : null; // le suivant se prépare pendant qu'on lit celui-ci
        const taux = Number(rep.headers.get('x-taux')) || 24000;
        const lecteur = rep.body.getReader();
        let reste = new Uint8Array(0);
        // On regroupe les petits paquets reçus : un tampon audio toutes les ≈ 0,3 s suffit (moins de travail pour l'iPhone).
        let lot: Float32Array[] = [];
        let echantillons = 0;
        const planifier = () => {
          if (!echantillons) return;
          const buf = ctx.createBuffer(1, echantillons, taux);
          const f = buf.getChannelData(0);
          let o = 0;
          for (const l of lot) (f.set(l, o), (o += l.length));
          lot = [];
          const n = echantillons;
          echantillons = 0;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          prochain = Math.max(prochain, ctx.currentTime + 0.03);
          src.start(prochain);
          prochain += n / taux;
          this.#sources.push(src);
          src.onended = () => {
            this.#sources = this.#sources.filter((x) => x !== src);
          };
          if (this.etat === 'charge') this.etat = 'lit';
        };
        for (;;) {
          const { done, value } = await lecteur.read();
          if (jeton !== this.#jeton) return;
          if (done) break;
          let brut = value;
          if (reste.length) {
            const j = new Uint8Array(reste.length + brut.length);
            j.set(reste);
            j.set(brut, reste.length);
            brut = j;
          }
          const n = brut.length >> 1; // échantillons entiers (16 bits)
          reste = brut.slice(n * 2);
          if (!n) continue;
          const pcm = new Int16Array(brut.buffer, brut.byteOffset, n);
          const f = new Float32Array(n);
          for (let k = 0; k < n; k++) f[k] = pcm[k] / 32768;
          lot.push(f);
          echantillons += n;
          // le tout premier son part tout de suite ; ensuite, des paquets d'environ 0,3 s
          if (echantillons >= taux * (this.etat === 'charge' ? 0.05 : 0.3)) planifier();
        }
        planifier();
      }
      // tout est planifié : on attend la fin du son pour redevenir « au repos »
      const reste_ms = Math.max(0, (prochain - ctx.currentTime) * 1000) + 150;
      setTimeout(() => {
        if (jeton === this.#jeton) this.#fini();
      }, reste_ms);
    } catch (e) {
      if (jeton !== this.#jeton || (e as Error).name === 'AbortError') return;
      this.erreur = (e as Error).message || 'Lecture impossible.';
      this.arreter();
    }
  }

  #fini() {
    this.id = null;
    this.etat = 'repos';
  }

  arreter() {
    this.#jeton++;
    this.#abort?.abort();
    this.#abort = null;
    for (const s of this.#sources) {
      try {
        s.stop();
      } catch {
        /* déjà arrêtée */
      }
    }
    this.#sources = [];
    this.#fini();
  }

  /** Pour la page du Tableau et les tests : le nettoyage appliqué avant de parler. */
  texteDit(t: string) {
    return pourLaVoix(t);
  }
}

export const lecteur = new Lecteur();
