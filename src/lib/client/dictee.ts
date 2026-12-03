// Dictée vocale. Deux moteurs :
//
// 1. « serveur » (si TRANSCRIPTION_URL ou TRANSCRIPTION_COMMAND est configuré) : le micro est enregistré
//    (MediaRecorder, tous navigateurs), puis transcrit par Whisper sur le serveur quand on touche « arrêter ».
//    C'est le plus fiable : pas de coupure, pas de doublons, et un bien meilleur français.
// 2. « navigateur » (API Web Speech) : texte en direct, mais absente de Firefox, en panne dans
//    Chromium/Brave (erreur « network »), et capricieuse sur téléphone. On la rend aussi solide que possible :
//    - sessions courtes relancées sur téléphone (le mode continu d'Android renvoie des doublons) ;
//    - le texte d'une session est RECONSTRUIT à chaque résultat (jamais accumulé) ;
//    - un provisoire jamais confirmé (fin de session brutale sur Android) est GARDÉ, pas effacé ;
//    - une « génération » par session : un résultat en retard après l'arrêt est ignoré ;
//    - un arrêt imprévu est signalé au lieu de laisser croire qu'on écoute encore.

export type EtatDictee = 'inactif' | 'ecoute' | 'transcription';

type Options = {
  /** la transcription serveur est-elle configurée ? */
  serveur: boolean;
  /** tout le texte dicté depuis le début de la dictée (provisoire compris) */
  surTexte: (texte: string) => void;
  surEtat: (e: EtatDictee) => void;
  surErreur: (message: string) => void;
  /** niveau sonore 0..1 (moteur serveur seulement), pour l'animation du micro */
  surNiveau?: (n: number) => void;
};

const MESSAGES: Record<string, string> = {
  'not-allowed': 'Le micro est refusé : autorise-le pour ce site (icône du cadenas dans la barre d’adresse ; sur iPhone : Réglages ▸ Safari ▸ Micro).',
  'service-not-allowed': 'La reconnaissance vocale est désactivée sur cet appareil (sur iPhone : active Siri et la dictée).',
  'audio-capture': 'Aucun micro disponible.',
  network:
    'La reconnaissance vocale de ce navigateur ne fonctionne pas (c’est le cas de Chromium, Brave, Opera…). Utilise Chrome, Edge ou Safari, ou active la transcription sur le serveur (voir README : TRANSCRIPTION_URL).'
};

const joindre = (a: string, b: string) => (a && b ? a.replace(/\s*$/, ' ') + b.replace(/^\s*/, '') : a || b);

const tactile = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function creerDictee(o: Options) {
  const SR = typeof window === 'undefined' ? null : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);
  const enregistrable = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const moteurServeur = o.serveur && enregistrable;
  let etat: EtatDictee = 'inactif';
  const changer = (e: EtatDictee) => {
    etat = e;
    o.surEtat(e);
  };

  // ─── Moteur « serveur » ────────────────────────────────────────────────
  let enreg: MediaRecorder | null = null;
  let flux: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let animation = 0;
  let limite: ReturnType<typeof setTimeout>;
  let annule = false;

  function libererMicro() {
    cancelAnimationFrame(animation);
    clearTimeout(limite);
    flux?.getTracks().forEach((t) => t.stop());
    flux = null;
    audioCtx?.close().catch(() => {});
    audioCtx = null;
    o.surNiveau?.(0);
  }

  async function demarrerServeur() {
    annule = false;
    changer('ecoute');
    try {
      flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      changer('inactif');
      const nom = (e as DOMException).name;
      o.surErreur(nom === 'NotAllowedError' ? MESSAGES['not-allowed'] : nom === 'NotFoundError' ? MESSAGES['audio-capture'] : `Le micro n’a pas pu démarrer (${nom}).`);
      return;
    }
    if (annule) return libererMicro();
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? '';
    const morceaux: Blob[] = [];
    const r = new MediaRecorder(flux, type ? { mimeType: type } : undefined);
    enreg = r;
    r.ondataavailable = (e) => e.data.size && morceaux.push(e.data);
    r.onstop = async () => {
      enreg = null;
      libererMicro();
      if (annule) return changer('inactif');
      changer('transcription');
      try {
        const blob = new Blob(morceaux, { type: r.mimeType || type || 'audio/webm' });
        const rep = await fetch('/api/dictee', { method: 'POST', headers: { 'Content-Type': blob.type.split(';')[0] || 'audio/webm' }, body: blob });
        if (!rep.ok) throw new Error((await rep.json().catch(() => ({}))).message ?? `HTTP ${rep.status}`);
        const { texte } = (await rep.json()) as { texte: string };
        if (!annule && texte) o.surTexte(texte);
        else if (!annule && !texte) o.surErreur('Je n’ai rien entendu. Rapproche-toi du micro et réessaie.');
      } catch (e) {
        if (!annule) o.surErreur(`La transcription a échoué : ${(e as Error).message}`);
      } finally {
        if (etat === 'transcription') changer('inactif');
      }
    };
    r.start(1000);
    // Niveau sonore pour l'animation (facultatif)
    try {
      audioCtx = new AudioContext();
      const an = audioCtx.createAnalyser();
      an.fftSize = 512;
      audioCtx.createMediaStreamSource(flux).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const boucle = () => {
        an.getByteTimeDomainData(buf);
        let s = 0;
        for (const v of buf) s += ((v - 128) / 128) ** 2;
        o.surNiveau?.(Math.min(1, Math.sqrt(s / buf.length) * 4));
        animation = requestAnimationFrame(boucle);
      };
      boucle();
    } catch {
      /* pas d'animation : sans importance */
    }
    limite = setTimeout(() => enreg?.state === 'recording' && enreg.stop(), 5 * 60_000); // 5 min max
  }

  // ─── Moteur « navigateur » (Web Speech) ───────────────────────────────
  let actif = false;
  let reco: any = null;
  let acquis = '';
  let langue = 'fr-CA';
  let generation = 0;
  let premiere = true;
  let derniereParole = 0;
  let relances = 0;
  const continu = !tactile();

  function session() {
    const gen = ++generation;
    const r = new SR();
    r.lang = langue;
    r.continuous = continu;
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finSession = '';
    let provSession = '';
    r.onresult = (ev: any) => {
      if (gen !== generation || !actif) return;
      let fin = '';
      let prov = '';
      for (let i = 0; i < ev.results.length; i++) {
        const t = ev.results[i][0]?.transcript ?? '';
        if (ev.results[i].isFinal) fin = joindre(fin, t);
        else prov = joindre(prov, t);
      }
      finSession = fin;
      provSession = prov;
      derniereParole = Date.now();
      relances = 0;
      o.surTexte(joindre(joindre(acquis, fin), prov));
    };
    r.onerror = (ev: any) => {
      if (gen !== generation) return;
      const e = String(ev.error);
      if (e === 'no-speech' || e === 'aborted') return; // la fin de session relancera
      if (e === 'language-not-supported' && langue !== 'fr-FR') {
        langue = 'fr-FR';
        return;
      }
      actif = false;
      // un refus lors d'une RELANCE automatique (iOS) : la dictée s'arrête, on le dit simplement
      if (!premiere && ['not-allowed', 'service-not-allowed'].includes(e)) o.surErreur('La dictée s’est arrêtée (le téléphone a coupé le micro). Touche le micro pour reprendre.');
      else o.surErreur(MESSAGES[e] ?? `La dictée a échoué (${e}).`);
    };
    r.onend = () => {
      if (gen !== generation) return;
      reco = null;
      // Android termine parfois une session sans jamais confirmer le dernier morceau : on le garde.
      acquis = joindre(acquis, finSession || provSession);
      o.surTexte(acquis);
      premiere = false;
      if (actif && Date.now() - derniereParole > 30_000) {
        actif = false; // long silence : on s'arrête
        o.surErreur('Dictée arrêtée après 30 secondes de silence.');
      }
      if (actif && ++relances > 40) actif = false; // le moteur boucle sans rien entendre
      if (!actif) return changer('inactif');
      setTimeout(() => actif && gen === generation && session(), 80);
    };
    try {
      r.start();
      reco = r;
    } catch {
      actif = false;
      if (premiere) o.surErreur('Le micro n’a pas pu démarrer. Réessaie dans un instant.');
      changer('inactif');
    }
  }

  return {
    /** un moteur est utilisable dans ce navigateur */
    disponible: moteurServeur || !!SR,
    /** le texte apparaît en direct (navigateur) ou à la fin (serveur) */
    enDirect: !moteurServeur,
    demarrer() {
      if (etat !== 'inactif') return;
      if (moteurServeur) return void demarrerServeur();
      if (!SR) return o.surErreur('Ce navigateur ne propose pas la dictée. Utilise Chrome, Edge ou Safari, ou active la transcription sur le serveur (README : TRANSCRIPTION_URL).');
      actif = true;
      acquis = '';
      premiere = true;
      relances = 0;
      derniereParole = Date.now();
      changer('ecoute');
      session();
    },
    /** arrête en gardant ce qui vient d'être dit (moteur serveur : lance la transcription) */
    arreter() {
      if (moteurServeur) {
        if (enreg?.state === 'recording') enreg.stop();
        else if (etat === 'ecoute') {
          annule = true;
          libererMicro();
          changer('inactif');
        }
        return;
      }
      actif = false;
      if (reco) {
        try {
          reco.stop();
        } catch {
          changer('inactif');
        }
      } else changer('inactif');
    },
    /** arrête tout de suite et ignore les résultats en retard (envoi, saisie au clavier, départ de la page) */
    annuler() {
      if (etat === 'inactif') return;
      if (moteurServeur) {
        annule = true;
        if (enreg?.state === 'recording') enreg.stop();
        else libererMicro();
        return changer('inactif');
      }
      actif = false;
      generation++;
      try {
        reco?.abort();
      } catch {
        /* déjà arrêtée */
      }
      reco = null;
      changer('inactif');
    }
  };
}
