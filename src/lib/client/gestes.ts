// Gestes et calques mobiles.
//
// Un « calque » (tiroir, feuille, palette) ouvert pousse une entrée d'historique peu profonde :
// le bouton ou le geste « retour » du téléphone le referme au lieu de quitter la page.
// Les liens placés DANS un calque doivent remplacer cette entrée (data-sveltekit-replacestate),
// sinon un retour arrière rouvrirait le calque.
import { goto } from '$app/navigation';
import { page } from '$app/state';

export function calqueOuvert(nom: string): boolean {
  return page.state.calque === nom;
}

export function ouvrirCalque(nom: string) {
  if (page.state.calque === nom) return;
  // Un calque en remplace un autre plutôt que de s'empiler.
  void goto(page.url.href, { state: { ...page.state, calque: nom }, shallow: true, replace: !!page.state.calque });
}

export function fermerCalque(nom: string) {
  if (page.state.calque === nom) history.back();
}

type OptionsGlisser = {
  /** élément déplacé pendant le geste (par défaut : l'élément lui-même) */
  feuille?: () => HTMLElement | null | undefined;
  /** sens du geste qui ferme */
  sens: 'bas' | 'gauche' | 'droite';
  fermer: () => void;
  /** n'agit que si cette condition est vraie (ex. : seulement sur mobile) */
  actif?: () => boolean;
};

/**
 * Action : glisser (doigt ou souris) dans le sens indiqué pour fermer une feuille ou un tiroir.
 * Le geste ne démarre qu'après quelques pixels dans le bon axe : les clics et le défilement
 * dans l'autre axe ne sont pas gênés.
 */
export function glisserPourFermer(el: HTMLElement, opts: OptionsGlisser) {
  let o = opts;
  let id = -1;
  let x0 = 0;
  let y0 = 0;
  let t0 = 0;
  let d = 0;
  let enCours = false;
  const feuille = () => o.feuille?.() ?? el;
  const vertical = () => o.sens === 'bas';
  const signe = () => (o.sens === 'gauche' ? -1 : 1);

  function bas(e: PointerEvent) {
    if (o.actif && !o.actif()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Suivi sur la fenêtre : le pointeur peut quitter l'élément avant que le geste ne s'engage.
    window.addEventListener('pointermove', bouge);
    window.addEventListener('pointerup', haut);
    window.addEventListener('pointercancel', annule);
    id = e.pointerId;
    x0 = e.clientX;
    y0 = e.clientY;
    t0 = performance.now();
    d = 0;
    enCours = false;
  }
  function bouge(e: PointerEvent) {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    const principal = vertical() ? dy : dx * signe();
    const secondaire = Math.abs(vertical() ? dx : dy);
    if (!enCours) {
      if (principal > 8 && principal > secondaire * 1.2) {
        enCours = true;
        try {
          el.setPointerCapture(id);
        } catch {
          /* pointeur déjà relâché */
        }
        const f = feuille();
        if (f) f.style.transition = 'none';
      } else if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
        id = -1; // autre geste : on laisse faire
        detacher();
      }
      return;
    }
    d = Math.max(0, principal);
    const f = feuille();
    if (f) f.style.transform = vertical() ? `translateY(${d}px)` : `translateX(${d * signe()}px)`;
  }
  function detacher() {
    window.removeEventListener('pointermove', bouge);
    window.removeEventListener('pointerup', haut);
    window.removeEventListener('pointercancel', annule);
  }
  function haut(e: PointerEvent) {
    if (e.pointerId !== id) return;
    detacher();
    id = -1;
    if (!enCours) return;
    enCours = false;
    // avale le clic qui suit un glissement
    // (retiré peu après : un glissement au doigt n'est en général suivi d'aucun clic)
    const avaler = (c: Event) => (c.stopPropagation(), c.preventDefault());
    el.addEventListener('click', avaler, { capture: true, once: true });
    setTimeout(() => el.removeEventListener('click', avaler, { capture: true }), 50);
    const f = feuille();
    if (!f) return;
    const taille = vertical() ? f.offsetHeight : f.offsetWidth;
    const vitesse = d / Math.max(1, performance.now() - t0);
    f.style.transition = 'transform 0.2s ease-out';
    if (d > taille * 0.28 || (vitesse > 0.5 && d > 30)) {
      f.style.transform = vertical() ? 'translateY(100%)' : `translateX(${100 * signe()}%)`;
      setTimeout(() => {
        o.fermer();
        f.style.transform = '';
        f.style.transition = '';
      }, 190);
    } else {
      f.style.transform = '';
      setTimeout(() => (f.style.transition = ''), 210);
    }
  }
  function annule(e: PointerEvent) {
    if (e.pointerId !== id) return;
    detacher();
    id = -1;
    enCours = false;
    const f = feuille();
    if (f) {
      f.style.transition = '';
      f.style.transform = '';
    }
  }
  el.addEventListener('pointerdown', bas);
  return {
    update(n: OptionsGlisser) {
      o = n;
    },
    destroy() {
      el.removeEventListener('pointerdown', bas);
      detacher();
    }
  };
}

/** Action : empêche le défilement de la page quand un doigt commence sur cet élément (poignées). */
export function bloquerDefilement(el: Element) {
  const f = (e: Event) => e.preventDefault();
  el.addEventListener('touchstart', f, { passive: false });
  return { destroy: () => el.removeEventListener('touchstart', f) };
}
