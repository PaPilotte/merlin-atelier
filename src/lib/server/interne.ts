// API interne pour le serveur MCP de Merlin. Écoute UNIQUEMENT sur 127.0.0.1:INTERNAL_PORT,
// un port que le tunnel Cloudflare n'expose pas, et exige le jeton partagé INTERNAL_TOKEN.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { config } from './config.ts';
import { emettre } from './bus.ts';
import { db } from './db.ts';
import { enregistrerSimulation, listerSimulations, lireSimulation } from './simulations.ts';
import { depot, imagePourModele, listerDepots, marquerLu } from './depot.ts';
import { carteSavoir, resume, notion, creerBrouillon, enregistrerForge } from './grimoire.ts';
import { signalerAuTour } from './hermes.ts';
import { COMPOSANTS } from '#lib/shared/composants.ts';
import type { Cible, Evenement } from '#lib/shared/types.ts';

const g = globalThis as unknown as { __atelierInterne?: http.Server };

function egal(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function corps(req: http.IncomingMessage): Promise<any> {
  let n = 0;
  const morceaux: Buffer[] = [];
  for await (const c of req) {
    n += c.length;
    if (n > 2_000_000) throw new Error('Corps trop gros');
    morceaux.push(c);
  }
  const s = Buffer.concat(morceaux).toString('utf8');
  return s ? JSON.parse(s) : {};
}

function lien(chemin: string) {
  return config.origin ? `${config.origin}${chemin}` : chemin;
}

export function notifier(titre: string, message: string, niveau: 'info' | 'rappel' | 'alerte' = 'info') {
  db().prepare('INSERT INTO notifications (titre, message, niveau, cree) VALUES (?, ?, ?, ?)').run(titre, message, niveau, new Date().toISOString());
  emettre({ type: 'notification', titre, message, niveau });
}

function montrer(cible: Cible, conversation?: string) {
  if (!signalerAuTour({ t: 'afficher', cible })) emettre({ type: 'afficher', conversation, cible });
}

async function router(req: http.IncomingMessage, url: URL): Promise<unknown> {
  const p = url.pathname;
  const m = req.method;
  // Réponses compactes : tout ce qui est renvoyé ici entre dans le contexte de Merlin.
  if (m === 'GET' && p === '/composants') {
    const nom = url.searchParams.get('nom');
    if (!nom) return Object.values(COMPOSANTS).map((c) => `${c.nom} : ${c.titre}`).join('\n');
    const c = COMPOSANTS[nom];
    if (!c) throw Object.assign(new Error(`Composant inconnu. Choix : ${Object.keys(COMPOSANTS).join(', ')}`), { code: 404 });
    return { pour: c.pour, params: c.params, exemple: c.exemple };
  }
  if (m === 'GET' && p === '/simulations')
    return listerSimulations().map((s) => ({ slug: s.slug, titre: s.titre, composant: s.mode === 'html' ? 'html' : s.composant, notions: s.notions }));
  if (m === 'GET' && p.startsWith('/simulations/')) {
    const s = lireSimulation(p.split('/')[2]);
    if (!s) throw Object.assign(new Error('Simulation introuvable'), { code: 404 });
    return s;
  }
  if (m === 'POST' && p === '/simulations') {
    const b = await corps(req);
    // Créer doit être facile : sans paramètres, on part de l'exemple du composant ; un paramètre
    // inconnu est signalé (avec la liste attendue) au lieu d'échouer en silence.
    const def = b.mode === 'composant' ? COMPOSANTS[b.composant as string] : undefined;
    const notes: string[] = [];
    if (def) {
      const p = (b.params && typeof b.params === 'object' ? b.params : {}) as Record<string, unknown>;
      if (!Object.keys(p).length) {
        b.params = def.exemple;
        notes.push(`paramètres de l'exemple (${JSON.stringify(def.exemple).slice(0, 200)}) : adapte-les au besoin avec le même slug`);
      }
      const inconnus = Object.keys(p).filter((k) => !(k in def.params));
      if (inconnus.length) notes.push(`ignorés : ${inconnus.join(', ')} ; attendus : ${Object.keys(def.params).join(', ')}`);
    }
    const s = await enregistrerSimulation({ ...b, auteur: 'merlin' });
    if (b.afficher !== false) montrer({ genre: 'simulation', slug: s.slug, titre: s.titre }, b.conversation);
    return { slug: s.slug, url: lien(`/simulations/${s.slug}`), affichee: b.afficher !== false, notes };
  }
  if (m === 'POST' && p === '/afficher') {
    const b = await corps(req);
    const cible = b.cible as Cible;
    if (!cible?.genre) throw new Error('cible.genre requis');
    if (cible.genre === 'notion' && !notion(cible.slug)) throw new Error(`Notion « ${cible.slug} » introuvable dans ~/grimoire/notions`);
    if (cible.genre === 'simulation') {
      const sim = lireSimulation(cible.slug);
      if (!sim) throw new Error(`Simulation « ${cible.slug} » introuvable`);
      cible.titre = sim.titre;
    }
    if (cible.genre === 'depot') cible.titre = depot(cible.id)?.nom;
    montrer(cible, b.conversation);
    return { ok: true };
  }
  if (m === 'POST' && p === '/qcm') {
    const b = await corps(req);
    if (!b.question || !Array.isArray(b.options) || b.options.length < 2) throw new Error('question et au moins 2 options requises');
    const options: string[] = b.options.slice(0, 6).map(String);
    const jeNeSaisPas = b.je_ne_sais_pas !== false;
    const qcm = {
      question: String(b.question),
      options: [...options, ...(jeNeSaisPas ? ['je ne sais pas'] : [])].map((texte, i) => ({ lettre: String.fromCharCode(65 + i), texte })),
      confiance: b.confiance !== false
    };
    // Dans une séance de l'Atelier : rattaché au message (il survit au rechargement).
    // Sinon (Merlin ailleurs) : diffusé tel quel aux pages ouvertes.
    if (!signalerAuTour({ t: 'qcm', qcm }))
      emettre({ type: 'qcm', conversation: b.conversation, question: qcm.question, options, jeNeSaisPas, confiance: qcm.confiance } as Evenement);
    return { ok: true };
  }
  if (m === 'POST' && p === '/progression') {
    const b = await corps(req);
    const pr = { etape: Number(b.etape), total: Number(b.total), nom: String(b.nom ?? '') };
    if (!signalerAuTour({ t: 'progression', ...pr })) emettre({ type: 'progression', conversation: b.conversation, ...pr });
    return { ok: true };
  }
  if (m === 'POST' && p === '/notification') {
    const b = await corps(req);
    notifier(String(b.titre ?? 'Merlin'), String(b.message ?? ''), b.niveau);
    return { ok: true };
  }
  if (m === 'GET' && p === '/depots') {
    const depuis = url.searchParams.get('depuis') ?? '';
    const nonLus = url.searchParams.get('non_lus') === '1';
    return listerDepots(100)
      .filter((d) => (!depuis || d.cree >= depuis) && (!nonLus || !d.lu))
      .slice(0, 30)
      .map((d) => ({ id: d.id, nom: d.nom, genre: d.genre, pages: d.pages ?? undefined, chemin: d.chemin, note: d.note || undefined, cree: d.cree.slice(0, 10), lu: !!d.lu }));
  }
  if (m === 'GET' && /^\/depots\/[^/]+\/image$/.test(p)) {
    const url = await imagePourModele(p.split('/')[2]);
    if (!url) throw Object.assign(new Error("Pas une image du dépôt"), { code: 404 });
    marquerLu(p.split('/')[2]);
    return { mime: 'image/jpeg', base64: url.slice(url.indexOf(',') + 1) };
  }
  if (m === 'GET' && p.startsWith('/depots/')) {
    const d = depot(p.split('/')[2]);
    if (!d) throw Object.assign(new Error('Pièce introuvable'), { code: 404 });
    marquerLu(d.id);
    const debut = Number(url.searchParams.get('debut') ?? 0);
    const texte = d.cheminTexte && fs.existsSync(d.cheminTexte) ? fs.readFileSync(d.cheminTexte, 'utf8') : '';
    const fin = Math.min(texte.length, debut + 12_000);
    return { nom: d.nom, genre: d.genre, pages: d.pages, chemin: d.chemin, cheminTexte: d.cheminTexte, note: d.note, texte: texte.slice(debut, fin), fin, longueur: texte.length };
  }
  if (m === 'GET' && p === '/carte') {
    const sujet = (url.searchParams.get('sujet') ?? '').slice(0, 200);
    if (!sujet.trim()) throw new Error('sujet requis');
    return carteSavoir(sujet, Math.min(4, Math.max(1, Number(url.searchParams.get('profondeur')) || 2)));
  }
  if (m === 'POST' && p === '/notion_proposer') {
    const b = await corps(req);
    if (!b.titre_propose || !String(b.titre_propose).trim()) throw new Error('titre_propose requis');
    if (!b.explication_brouillon || !String(b.explication_brouillon).trim()) throw new Error('explication_brouillon requis');
    if (b.notion_cible && !notion(String(b.notion_cible))) throw new Error(`notion_cible « ${b.notion_cible} » introuvable : laisse vide pour une nouvelle notion`);
    const br = creerBrouillon({
      notionCible: b.notion_cible ? String(b.notion_cible) : null,
      titrePropose: String(b.titre_propose),
      type: b.type ? String(b.type) : undefined,
      cours: b.cours ? String(b.cours) : undefined,
      explicationBrouillon: String(b.explication_brouillon),
      decouleDe: Array.isArray(b.decoule_de) ? b.decoule_de : undefined,
      meneA: Array.isArray(b.mene_a) ? b.mene_a : undefined,
      pieges: Array.isArray(b.pieges) ? b.pieges : undefined,
      lacunes: Array.isArray(b.lacunes) ? b.lacunes : undefined
    });
    montrer({ genre: 'markdown', titre: 'Brouillon à organiser', contenu: `Ouvre [[${br.titrePropose}]] dans Grimoire → Brouillons pour l'écrire dans tes mots et l'organiser sur la carte.` }, b.conversation);
    return { id: br.id, url: lien(`/grimoire/brouillons/${br.id}`), rappel: "Ne propose pas ton explication comme si c'était la sienne : c'est à Pat de l'écrire, tu n'es qu'auditeur ensuite." };
  }
  if (m === 'POST' && p === '/forge_resultat') {
    const b = await corps(req);
    if (!['reussie', 'aidee', 'ratee'].includes(b.resultat)) throw new Error('resultat doit être reussie | aidee | ratee');
    if (!b.slug) throw new Error('slug requis');
    const n = await enregistrerForge(String(b.slug), b.resultat);
    return { slug: n.slug, forge: n.forge, derniere_forge: n.derniereForge, prochaine_forge: n.prochaineForge };
  }
  if (m === 'GET' && p === '/etat') {
    const r = resume();
    return {
      aujourdhui: r.aujourdhui,
      total: r.total,
      parEtat: r.parEtat,
      dues: r.dues.map((n) => `${n.slug} (${n.forge}, ${n.prochaineForge})`),
      anomalies: r.anomalies.filter((a) => a.gravite !== 'info').slice(0, 20)
    };
  }
  throw Object.assign(new Error('Route inconnue'), { code: 404 });
}

export function demarrerInterne() {
  if (g.__atelierInterne) return;
  if (!config.internalToken || config.internalToken.length < 16) {
    console.warn('[atelier] INTERNAL_TOKEN absent ou trop court (≥ 16 caractères) : le pont MCP est désactivé.');
    return;
  }
  const srv = http.createServer(async (req, res) => {
    const envoyer = (code: number, v: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(v));
    };
    const auth = req.headers.authorization ?? '';
    if (!egal(auth, `Bearer ${config.internalToken}`)) return envoyer(401, { erreur: 'jeton interne invalide' });
    try {
      envoyer(200, await router(req, new URL(req.url ?? '/', 'http://interne')));
    } catch (e) {
      envoyer((e as { code?: number }).code ?? 400, { erreur: (e as Error).message });
    }
  });
  srv.on('error', (e) => console.error('[atelier] API interne :', e.message));
  srv.listen(config.internalPort, '127.0.0.1', () => console.log(`[atelier] pont MCP sur 127.0.0.1:${config.internalPort}`));
  g.__atelierInterne = srv;
}
