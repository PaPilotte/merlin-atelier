// Dictée vocale (API Web Speech du navigateur), rendue fiable sur téléphone.
//
// - Sessions courtes relancées automatiquement : sur mobile, la reconnaissance s'arrête d'elle-même
//   au premier silence, et le mode « continu » d'Android renvoie des résultats en double.
// - Le texte d'une session est RECONSTRUIT à chaque résultat (jamais accumulé) : pas de doublons.
// - Une « génération » par session : un résultat en retard après l'arrêt est ignoré.
// - Arrêt de lui-même après 20 s sans parole.

type Options = {
  /** mode continu (ordinateur) ; sur téléphone, sessions courtes relancées */
  continu: boolean;
  /** tout le texte dicté depuis le début (sessions précédentes + en cours, provisoire compris) */
  surTexte: (texte: string) => void;
  surFin: () => void;
  surErreur: (message: string) => void;
};

const MESSAGES: Record<string, string> = {
  'not-allowed': 'Le micro est refusé : autorise-le pour ce site (sur iPhone : Réglages ▸ Safari ▸ Micro).',
  'service-not-allowed': 'La reconnaissance vocale est désactivée sur cet appareil (sur iPhone : active Siri et la dictée).',
  'audio-capture': 'Aucun micro disponible.',
  network: 'La reconnaissance vocale du navigateur a besoin d’internet.'
};

const joindre = (a: string, b: string) => (a && b ? a.replace(/\s*$/, ' ') + b.replace(/^\s*/, '') : a || b);

export function creerDictee(o: Options) {
  const SR = typeof window === 'undefined' ? null : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);
  let actif = false;
  let reco: any = null;
  let acquis = '';
  let langue = 'fr-CA';
  let generation = 0;
  let premiere = true;
  let derniereParole = 0;

  function session() {
    const gen = ++generation;
    const r = new SR();
    r.lang = langue;
    r.continuous = o.continu;
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finSession = '';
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
      derniereParole = Date.now();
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
      // un refus lors d'une RELANCE automatique (iOS) : on s'arrête sans alarmer
      if (premiere || !['not-allowed', 'service-not-allowed'].includes(e)) o.surErreur(MESSAGES[e] ?? `La dictée a échoué (${e}).`);
    };
    r.onend = () => {
      if (gen !== generation) return;
      reco = null;
      acquis = joindre(acquis, finSession);
      o.surTexte(acquis); // le provisoire non confirmé disparaît
      premiere = false;
      if (actif && Date.now() - derniereParole > 20_000) actif = false; // long silence : on s'arrête
      if (!actif) return o.surFin();
      setTimeout(() => actif && gen === generation && session(), 120);
    };
    try {
      r.start();
      reco = r;
    } catch {
      actif = false;
      if (premiere) o.surErreur('Le micro n’a pas pu démarrer. Réessaie dans un instant.');
      o.surFin();
    }
  }

  return {
    disponible: !!SR,
    demarrer() {
      if (!SR || actif) return;
      actif = true;
      acquis = '';
      premiere = true;
      derniereParole = Date.now();
      session();
    },
    /** arrête en gardant ce qui vient d'être dit */
    arreter() {
      actif = false;
      if (reco) {
        try {
          reco.stop();
        } catch {
          o.surFin();
        }
      } else o.surFin();
    },
    /** arrête tout de suite et ignore les résultats en retard (envoi, saisie au clavier) */
    annuler() {
      if (!actif && !reco) return;
      actif = false;
      generation++;
      try {
        reco?.abort();
      } catch {
        /* déjà arrêtée */
      }
      reco = null;
      o.surFin();
    }
  };
}
