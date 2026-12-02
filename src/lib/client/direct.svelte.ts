// Connexion « en direct » du navigateur : un seul EventSource partagé par toute l'application.
import type { Cible, Evenement } from '#lib/shared/types.ts';

type Ecouteur = (e: Evenement) => void;
const ecouteurs = new Set<Ecouteur>();
let source: EventSource | null = null;

export const direct = $state({
  connecte: false,
  nonLues: 0,
  /** dernière demande d'affichage de Merlin, consommée par la Salle d'étude */
  aAfficher: null as Cible | null,
  toasts: [] as { id: number; titre: string; message: string; niveau: string; lien?: string }[]
});

let n = 0;
export function toast(titre: string, message = '', niveau = 'info', lien?: string) {
  const id = ++n;
  direct.toasts.push({ id, titre, message, niveau, lien });
  setTimeout(() => (direct.toasts = direct.toasts.filter((t) => t.id !== id)), niveau === 'alerte' ? 9000 : 5000);
}

export function connecter() {
  if (source || typeof window === 'undefined') return;
  source = new EventSource('/api/flux');
  source.onopen = () => (direct.connecte = true);
  source.onerror = () => (direct.connecte = false);
  source.onmessage = (m) => {
    let e: Evenement;
    try {
      e = JSON.parse(m.data);
    } catch {
      return;
    }
    if (e.type === 'notification') {
      direct.nonLues++;
      toast(e.titre, e.message, e.niveau ?? 'info', '/?boite=1');
    }
    for (const f of ecouteurs) f(e);
  };
  fetch('/api/notifications')
    .then((r) => r.json())
    .then((l: { lue: number }[]) => (direct.nonLues = l.filter((x) => !x.lue).length))
    .catch(() => {});
}

export function ecouter(f: Ecouteur): () => void {
  ecouteurs.add(f);
  return () => ecouteurs.delete(f);
}

/** Ré-exécute `f` (avec un léger délai groupé) quand le grimoire change sur le disque. */
export function surGrimoire(f: () => void, delai = 250): () => void {
  let t: ReturnType<typeof setTimeout>;
  return ecouter((e) => {
    if (e.type === 'grimoire' || e.type === 'simulation' || e.type === 'depot') {
      clearTimeout(t);
      t = setTimeout(f, delai);
    }
  });
}
