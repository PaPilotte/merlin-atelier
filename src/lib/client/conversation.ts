// Conversation vocale avec Merlin, en tours de parole naturels, tout en local :
//
//   micro ─► détection de parole (navigateur) ─► WAV ─► /api/dictee (Parakeet) ─► message à Merlin
//   réponse de Merlin en flux ─► découpée en phrases ─► /api/voix/parler (Pocket TTS) ─► haut-parleur
//
// - Le micro reste ouvert pendant que Merlin parle : si Pat parle par-dessus, Merlin se tait (interruption).
//   Pour ne pas s'interrompre lui-même, l'annulation d'écho du navigateur est activée, et pendant que Merlin
//   parle le seuil est plus haut et il faut parler un peu plus longtemps (300 ms) pour couper.
// - Chrome n'annule l'écho que pour le son joué par un élément <audio> : la voix passe donc par
//   AudioContext ─► MediaStreamDestination ─► <audio>.
// - Sans serveur vocal (VOIX_URL), la voix du navigateur (speechSynthesis) prend le relais.
import { erreurMicro, microPossible, ouvrirMicro, enWav, transcrireWav, type Micro } from './micro.ts';

export type EtatConversation = 'arret' | 'ecoute' | 'entend' | 'transcription' | 'reflexion' | 'parole' | 'pause';

type Options = {
  voixServeur: boolean;
  voix: () => string;
  surEtat: (e: EtatConversation) => void;
  /** niveau du micro 0..1 (animation) */
  surNiveau?: (n: number) => void;
  /** Pat a fini de parler : envoyer à Merlin. Renvoie false si l'envoi a échoué. */
  surEnonce: (texte: string) => Promise<boolean>;
  surErreur: (message: string) => void;
};

const TRAME_MS = 20;
const PREROLL = 15; // 300 ms gardées avant le début de la parole
const DEBUT = 8; // 160 ms au-dessus du seuil pour commencer
const DEBUT_INTERRUPTION = 15; // 300 ms pendant que Merlin parle
const SILENCE_FIN = 40; // 800 ms de silence pour finir son tour
const MIN_PAROLE = 12; // moins de 240 ms de voix : un bruit, pas une phrase
const MAX_TRAMES = (60 * 1000) / TRAME_MS;

/** Nettoie un morceau de Markdown pour la voix (le serveur nettoie aussi). */
export function pourLaVoix(t: string): string {
  return t
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/📍\s*\d+\s*\/\s*\d+\s*·?/g, ' ')
    .replace(/[*_`#>|~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Découpe le texte reçu en phrases prêtes à dire. Garde le reste (phrase pas finie, bloc de code ou de
 * formule pas encore fermé) dans `reste`.
 */
export function couperPhrases(tampon: string, fin = false): { phrases: string[]; reste: string } {
  const phrases: string[] = [];
  let t = tampon;
  for (;;) {
    // Les blocs ``` et $$ ne sont jamais coupés : leur contenu est masqué pour la recherche des fins de phrase,
    // et rien n'est coupé après un bloc encore ouvert.
    let masque = t.replace(/```[\s\S]*?```|\$\$[\s\S]*?\$\$/g, (x) => ' '.repeat(x.length));
    const ouvert = masque.search(/```|\$\$/);
    if (ouvert >= 0) masque = masque.slice(0, ouvert);
    // fin de phrase : . ! ? … suivi d'un espace, ou saut de ligne ; au moins 6 caractères (évite « M. », « 1. »)
    const re = /([.!?…]+["»”)]?)(\s+)|\n+/g;
    let coupe = -1;
    let m: RegExpExecArray | null;
    while ((m = re.exec(masque))) {
      const fin = m.index + (m[1]?.length ?? 0);
      if (pourLaVoix(t.slice(0, fin)).length >= 6 || m[0].startsWith('\n')) {
        coupe = m.index + m[0].length;
        break;
      }
    }
    if (coupe < 0) break;
    const p = pourLaVoix(t.slice(0, coupe));
    if (/[\p{L}\p{N}]/u.test(p)) phrases.push(p);
    t = t.slice(coupe);
  }
  if (fin) {
    const p = pourLaVoix(t.replace(/```[\s\S]*$/, '').replace(/\$\$[\s\S]*$/, ''));
    if (/[\p{L}\p{N}]/u.test(p)) phrases.push(p);
    t = '';
  }
  return { phrases, reste: t };
}

const chromeDesktopOuAndroid = () => typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent) && !/iPhone|iPad/.test(navigator.userAgent);

export function creerConversation(o: Options) {
  let etat: EtatConversation = 'arret';
  const changer = (e: EtatConversation) => {
    if (etat !== e) {
      etat = e;
      o.surEtat(e);
    }
  };

  let ctx: AudioContext | null = null;
  let micro: Micro | null = null;
  let sortie: AudioNode | null = null;
  let element: HTMLAudioElement | null = null;

  // ─── Écoute ───────────────────────────────────────────────────────────
  let plancher = 0.004;
  let au_dessus = 0;
  let silence = 0;
  let voix_trames = 0;
  let avant: Float32Array[] = [];
  let enonce: Float32Array[] = [];
  let lissage = 0;
  let annulTranscription: AbortController | null = null;

  function trame(t: Float32Array, rms: number) {
    lissage = lissage * 0.7 + Math.min(1, rms * 6) * 0.3;
    o.surNiveau?.(etat === 'ecoute' || etat === 'entend' || etat === 'parole' ? lissage : 0);
    if (etat === 'entend') {
      enonce.push(t);
      const seuilFin = Math.max(0.008, plancher * 2.2);
      if (rms > seuilFin) {
        silence = 0;
        voix_trames++;
      } else silence++;
      if (silence >= SILENCE_FIN || enonce.length >= MAX_TRAMES) void finEnonce();
      return;
    }
    if (etat !== 'ecoute' && etat !== 'parole') return;
    const parle = etat === 'parole';
    const seuil = parle ? Math.max(0.035, plancher * 7) : Math.max(0.012, plancher * 3.2);
    avant.push(t);
    if (avant.length > PREROLL) avant.shift();
    if (rms > seuil) au_dessus++;
    else {
      au_dessus = Math.max(0, au_dessus - 2);
      // le plancher de bruit ne s'apprend que hors parole (et pas sur l'écho de Merlin)
      if (!parle) plancher = rms < plancher ? plancher * 0.9 + rms * 0.1 : plancher * 0.998 + rms * 0.002;
    }
    if (au_dessus >= (parle ? DEBUT_INTERRUPTION : DEBUT)) {
      if (parle) taire(); // Pat coupe la parole : Merlin se tait
      enonce = [...avant];
      voix_trames = au_dessus;
      avant = [];
      au_dessus = 0;
      silence = 0;
      changer('entend');
    }
  }

  async function finEnonce() {
    const audio = enonce;
    enonce = [];
    if (voix_trames < MIN_PAROLE) return changer('ecoute');
    changer('transcription');
    annulTranscription = new AbortController();
    let texte = '';
    try {
      texte = (await transcrireWav(enWav(audio), annulTranscription.signal)).trim();
    } catch (e) {
      if (etat === 'arret') return;
      o.surErreur(`La transcription a échoué : ${(e as Error).message}`);
    }
    if (etat !== 'transcription') return; // arrêté ou mis en pause entre-temps
    // bruits transcrits en « Euh. », « Hm. »… : on ignore
    if (!texte || /^(euh|hum|hm+|mh+|ah|oh|bah|ben)[.!?…\s]*$/i.test(texte)) return changer('ecoute');
    changer('reflexion');
    // muet reste vrai jusqu'à preparerReponse() : la fin d'une réponse interrompue ne sera pas dite
    const ok = await o.surEnonce(texte);
    if (!ok && (etat as EtatConversation) === 'reflexion') changer('ecoute');
  }

  // ─── Parole ───────────────────────────────────────────────────────────
  let tampon = '';
  let file: { texte: string; audio?: Promise<Response | null> }[] = [];
  let muet = false;
  let reponseFinie = false;
  let lecture = false;
  let annulVoix = new AbortController();
  let sources: AudioBufferSourceNode[] = [];
  let prochain = 0;

  function nouvelleReponse() {
    tampon = '';
    file = [];
    muet = false;
    reponseFinie = false;
  }

  function demander(texte: string) {
    if (!o.voixServeur) return undefined;
    return fetch('/api/voix/parler', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texte, voix: o.voix() }),
      signal: annulVoix.signal
    }).catch(() => null);
  }

  function prechargerSuivantes() {
    // deux phrases d'avance : la suivante est prête quand la courante se termine
    for (const p of file.slice(0, 2)) p.audio ??= demander(p.texte);
  }

  async function jouerPcm(rep: Response) {
    const taux = Number(rep.headers.get('X-Taux')) || 24000;
    const lecteur = rep.body!.getReader();
    let reste: Uint8Array | null = null;
    let morceaux: Float32Array[] = [];
    let n = 0;
    const planifier = () => {
      if (!n || !ctx || !sortie) return;
      const buf = ctx.createBuffer(1, n, taux);
      const canal = buf.getChannelData(0);
      let o = 0;
      for (const m of morceaux) {
        canal.set(m, o);
        o += m.length;
      }
      morceaux = [];
      n = 0;
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.connect(sortie);
      prochain = Math.max(prochain, ctx.currentTime + 0.04);
      s.start(prochain);
      prochain += buf.duration;
      sources.push(s);
      s.onended = () => (sources = sources.filter((x) => x !== s));
    };
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done || muet) break;
      let octets = value;
      if (reste) {
        octets = new Uint8Array(reste.length + value.length);
        octets.set(reste);
        octets.set(value, reste.length);
        reste = null;
      }
      if (octets.length % 2) {
        reste = octets.slice(-1);
        octets = octets.slice(0, -1);
      }
      const v = new DataView(octets.buffer, octets.byteOffset, octets.length);
      const f = new Float32Array(octets.length / 2);
      for (let i = 0; i < f.length; i++) f[i] = v.getInt16(i * 2, true) / 32768;
      morceaux.push(f);
      n += f.length;
      // par paquets de 120 ms : assez gros pour éviter les craquements, assez petits pour démarrer vite
      if (n >= taux * 0.12) planifier();
    }
    if (!muet) planifier();
    else lecteur.cancel().catch(() => {});
  }

  function direNavigateur(texte: string) {
    return new Promise<void>((ok) => {
      const u = new SpeechSynthesisUtterance(texte);
      u.lang = 'fr-FR';
      const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith('fr'));
      if (v) u.voice = v;
      u.onend = u.onerror = () => ok();
      speechSynthesis.speak(u);
    });
  }

  async function attendreFinAudio() {
    while (!muet && ctx && prochain > ctx.currentTime) await new Promise((r) => setTimeout(r, 50));
  }

  async function lire() {
    if (lecture) return;
    lecture = true;
    try {
      while (file.length && !muet) {
        prechargerSuivantes();
        const p = file[0];
        if (etat === 'reflexion' || etat === 'ecoute') changer('parole');
        if (o.voixServeur) {
          const rep = await p.audio;
          if (muet) break;
          if (rep?.ok && rep.body) await jouerPcm(rep).catch(() => {}); // flux coupé (interruption)
          else if (rep && !rep.ok) o.surErreur(`La voix de Merlin ne répond pas (${rep.status}).`);
        } else if (typeof speechSynthesis !== 'undefined') await direNavigateur(p.texte);
        file.shift();
      }
      await attendreFinAudio();
    } finally {
      lecture = false;
    }
    if (muet) return;
    if (file.length) return void lire();
    if (reponseFinie && etat === 'parole') changer('ecoute');
  }

  /** Coupe la voix de Merlin tout de suite (interruption, pause, arrêt). */
  function taire() {
    muet = true;
    file = [];
    tampon = '';
    annulVoix.abort();
    annulVoix = new AbortController();
    for (const s of sources)
      try {
        s.stop();
      } catch {
        /* déjà fini */
      }
    sources = [];
    prochain = 0;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }

  return {
    disponible: microPossible(),
    get etat() {
      return etat;
    },
    /** À appeler depuis un clic (le navigateur exige un geste pour le son et le micro). */
    async demarrer() {
      if (etat !== 'arret') return;
      try {
        ctx = new AudioContext();
        await ctx.resume();
        if (chromeDesktopOuAndroid() && 'createMediaStreamDestination' in ctx) {
          const dest = ctx.createMediaStreamDestination();
          element = new Audio();
          element.srcObject = dest.stream;
          await element.play();
          sortie = dest;
        } else sortie = ctx.destination;
      } catch {
        sortie = ctx?.destination ?? null; // lecture directe : l'interruption marche moins bien, sans plus
      }
      if (!o.voixServeur && typeof speechSynthesis !== 'undefined') speechSynthesis.getVoices();
      try {
        micro = await ouvrirMicro(trame, ctx!);
      } catch (e) {
        o.surErreur(erreurMicro(e));
        this.arreter();
        return;
      }
      plancher = 0.004;
      avant = [];
      au_dessus = 0;
      changer('ecoute');
    },
    arreter() {
      taire();
      annulTranscription?.abort();
      micro?.fermer();
      micro = null;
      element?.pause();
      if (element) element.srcObject = null;
      element = null;
      ctx?.close().catch(() => {});
      ctx = null;
      sortie = null;
      o.surNiveau?.(0);
      changer('arret');
    },
    /** Pause : Merlin se tait et n'écoute plus. */
    basculerPause() {
      if (etat === 'arret') return;
      if (etat === 'pause') {
        avant = [];
        au_dessus = 0;
        return changer('ecoute');
      }
      taire();
      annulTranscription?.abort();
      enonce = [];
      changer('pause');
    },
    /** Interrompre Merlin (bouton) sans attendre de parler par-dessus. */
    interrompre() {
      if (etat === 'parole' || etat === 'reflexion') {
        taire();
        changer('ecoute');
      }
    },
    /** Texte de la réponse de Merlin, au fil de l'eau. */
    recevoir(delta: string) {
      if (muet || (etat !== 'reflexion' && etat !== 'parole')) return;
      tampon += delta;
      const { phrases, reste } = couperPhrases(tampon);
      tampon = reste;
      if (phrases.length) {
        file.push(...phrases.map((texte) => ({ texte })));
        void lire();
      }
    },
    /** La réponse de Merlin est complète. */
    finReponse() {
      if (etat === 'arret' || etat === 'pause') return;
      reponseFinie = true;
      if (!muet) {
        const { phrases } = couperPhrases(tampon, true);
        tampon = '';
        file.push(...phrases.map((texte) => ({ texte })));
      }
      if (file.length) void lire();
      else if (!lecture && (etat === 'reflexion' || etat === 'parole')) changer('ecoute');
    },
    /** Juste avant de suivre la réponse de Merlin à un message (dit ou tapé) : elle sera lue. */
    preparerReponse() {
      if (etat === 'arret' || etat === 'pause') return;
      if (etat === 'parole') taire();
      nouvelleReponse();
      changer('reflexion');
    },
    /** Pat a parlé, mais l'envoi a été abandonné. */
    reprendre() {
      if (etat === 'reflexion' || etat === 'transcription') changer('ecoute');
    }
  };
}

/** Fait entendre une voix (choix de la voix de Merlin). */
export async function apercuVoix(voix: string, texte = 'Bonjour ! C’est moi, Merlin. On s’y remet ?') {
  const r = await fetch('/api/voix/parler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texte, voix }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const taux = Number(r.headers.get('X-Taux')) || 24000;
  const octets = new Uint8Array(await r.arrayBuffer());
  const v = new DataView(octets.buffer, 0, octets.length - (octets.length % 2));
  const ctx = new AudioContext();
  const buf = ctx.createBuffer(1, v.byteLength / 2, taux);
  const c = buf.getChannelData(0);
  for (let i = 0; i < c.length; i++) c[i] = v.getInt16(i * 2, true) / 32768;
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.connect(ctx.destination);
  s.onended = () => ctx.close().catch(() => {});
  s.start();
}
