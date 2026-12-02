#!/usr/bin/env node
// Serveur MCP « atelier » (stdio) : les mains de Merlin dans l'Atelier.
// Hermes le lance (mcp_servers.atelier dans config.yaml) ; il parle à l'Atelier par l'API interne
// sur 127.0.0.1, protégée par INTERNAL_TOKEN. Les outils apparaissent chez Merlin en mcp_atelier_*.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const BASE = (process.env.ATELIER_INTERNAL_URL || 'http://127.0.0.1:8661').replace(/\/+$/, '');
const JETON = process.env.ATELIER_INTERNAL_TOKEN || process.env.INTERNAL_TOKEN || '';

async function appel(methode: 'GET' | 'POST', chemin: string, corps?: unknown) {
  const r = await fetch(BASE + chemin, {
    method: methode,
    headers: { Authorization: `Bearer ${JETON}`, 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : JSON.stringify(corps),
    signal: AbortSignal.timeout(20_000)
  }).catch((e) => {
    throw new Error(`L'Atelier ne répond pas sur ${BASE} (${(e as Error).message}). Le service merlin-atelier tourne-t-il ?`);
  });
  const v = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(String(v.erreur ?? `HTTP ${r.status}`));
  return v;
}

const texte = (v: unknown) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) }] });
const echec = (e: unknown) => ({ content: [{ type: 'text' as const, text: `Erreur : ${(e as Error).message}` }], isError: true });
const sur =
  <A,>(f: (a: A) => Promise<ReturnType<typeof texte> | { content: unknown[] }>) =>
  async (a: A) => {
    try {
      return (await f(a)) as never;
    } catch (e) {
      return echec(e) as never;
    }
  };

const serveur = new McpServer({ name: 'atelier', version: '0.1.0' });

serveur.registerTool(
  'composants',
  {
    title: 'Composants de simulation',
    description:
      "Liste les composants de simulation intégrés de l'Atelier (transformation-2d, fonction, circuit-logique, neurone-lif, hopfield, systeme-dynamique, trace-code), avec leurs paramètres et un exemple. À lire avant simulation_creer en mode composant.",
    inputSchema: {}
  },
  sur(async () => texte(await appel('GET', '/composants')))
);

serveur.registerTool(
  'simulation_creer',
  {
    title: 'Créer et afficher une simulation',
    description:
      "Crée une simulation interactive, l'enregistre dans ~/grimoire/simulations/ et l'affiche à côté du chat de Pat. " +
      "Préfère un composant intégré (fiable) : donne `composant` + `params`. Sinon `html` : un document HTML/JS autonome " +
      '(canvas/SVG, bibliothèques seulement depuis cdn.jsdelivr.net, cdnjs.cloudflare.com ou unpkg.com, aucun appel réseau), exécuté dans un bac à sable. ' +
      'Relie-la aux notions du grimoire qu’elle illustre. Une simulation sert à faire PRÉDIRE puis vérifier, pas à montrer la réponse.',
    inputSchema: {
      titre: z.string().describe('Titre court'),
      description: z.string().optional().describe('Une ou deux phrases : quoi observer, quoi prédire'),
      composant: z.string().optional().describe('Nom du composant intégré (voir atelier_composants)'),
      params: z.record(z.string(), z.any()).optional().describe('Paramètres du composant'),
      html: z.string().optional().describe('Mode HTML libre : document complet ou fragment'),
      notions: z.array(z.string()).optional().describe('Slugs des notions du grimoire illustrées'),
      slug: z.string().optional().describe('Pour MODIFIER une simulation existante (même slug)'),
      afficher: z.boolean().optional().describe('Afficher tout de suite à Pat (défaut : oui)')
    }
  },
  sur(async (a) => {
    const mode = a.html ? 'html' : 'composant';
    const r = await appel('POST', '/simulations', { ...a, mode });
    return texte(`Simulation enregistrée (${r.slug})${r.affichee ? ' et affichée à Pat' : ''}. Lien : ${r.url}`);
  })
);

serveur.registerTool(
  'simulations_lister',
  { title: 'Lister les simulations', description: 'Liste les simulations existantes (slug, titre, notions liées).', inputSchema: {} },
  sur(async () => texte(await appel('GET', '/simulations')))
);

serveur.registerTool(
  'afficher',
  {
    title: 'Afficher dans le panneau',
    description:
      "Ouvre quelque chose dans le panneau à côté du chat : une notion du grimoire (genre 'notion' + slug), une simulation existante ('simulation' + slug), " +
      "une séance ('seance' + slug), une pièce du dépôt ('depot' + id), ou un court document Markdown ('markdown' + titre + contenu : carte de leçon, schéma, tableau).",
    inputSchema: {
      genre: z.enum(['notion', 'simulation', 'seance', 'depot', 'markdown']),
      slug: z.string().optional(),
      id: z.string().optional(),
      titre: z.string().optional(),
      contenu: z.string().optional()
    }
  },
  sur(async (a) => {
    const cible =
      a.genre === 'depot'
        ? { genre: 'depot', id: a.id ?? a.slug }
        : a.genre === 'markdown'
          ? { genre: 'markdown', titre: a.titre ?? '', contenu: a.contenu ?? '' }
          : { genre: a.genre, slug: a.slug };
    await appel('POST', '/afficher', { cible });
    return texte('Affiché.');
  })
);

serveur.registerTool(
  'qcm',
  {
    title: 'QCM cliquable',
    description:
      "Affiche un QCM cliquable (sondage de prérequis). Pat choisit une option, règle sa confiance et ajoute sa pensée : sa réponse t'arrive dans le chat au format « B · 70% · pensée ». " +
      "Écris AUSSI la question dans ton message (elle reste lisible dans l'historique). Une question à la fois.",
    inputSchema: {
      question: z.string(),
      options: z.array(z.string()).min(2).max(6).describe('Sans les lettres : elles sont ajoutées (A, B, C…)'),
      je_ne_sais_pas: z.boolean().optional().describe('Ajoute « E. je ne sais pas » (défaut : oui)')
    }
  },
  sur(async (a) => texte(await appel('POST', '/qcm', a)))
);

serveur.registerTool(
  'progression',
  {
    title: 'Progression de la leçon',
    description: 'Met à jour la barre de progression de la leçon (équivalent visuel de « 📍 3/7 · nom de l’étape »).',
    inputSchema: { etape: z.number().int().min(0), total: z.number().int().min(1), nom: z.string() }
  },
  sur(async (a) => texte(await appel('POST', '/progression', a)))
);

serveur.registerTool(
  'depots',
  {
    title: 'Pièces déposées par Pat',
    description: 'Liste ce que Pat a téléversé (photos de notes, PDF de cours, code) : id, nom, genre, chemin sur le disque, texte extrait, lu ou non.',
    inputSchema: {
      non_lus: z.boolean().optional().describe('Seulement ce que tu n’as pas encore consulté'),
      depuis: z.string().optional().describe('Date ISO minimale')
    }
  },
  sur(async (a) => {
    const q = new URLSearchParams();
    if (a.non_lus) q.set('non_lus', '1');
    if (a.depuis) q.set('depuis', a.depuis);
    return texte(await appel('GET', `/depots?${q}`));
  })
);

serveur.registerTool(
  'depot_lire',
  {
    title: 'Lire une pièce déposée',
    description:
      "Lit une pièce du dépôt. Image : te la montre (réduite). PDF : texte extrait page par page (40 000 caractères à la fois, utilise `debut` pour la suite). Code / texte : le contenu. Rappel : jamais faire un travail noté à la place de Pat.",
    inputSchema: { id: z.string(), debut: z.number().int().min(0).optional() }
  },
  sur(async (a) => {
    const info = await appel('GET', `/depots/${encodeURIComponent(a.id)}?debut=${a.debut ?? 0}`);
    if (info.genre === 'image') {
      const img = await appel('GET', `/depots/${encodeURIComponent(a.id)}/image`);
      return {
        content: [
          { type: 'text' as const, text: `Image « ${info.nom} » (${info.chemin})${info.note ? ` — note de Pat : ${info.note}` : ''}` },
          { type: 'image' as const, data: String(img.base64), mimeType: String(img.mime) }
        ]
      };
    }
    const { texte: t, longueur, ...meta } = info as Record<string, unknown>;
    const suite = Number(longueur) > (a.debut ?? 0) + 40_000 ? `\n\n[… suite : debut=${(a.debut ?? 0) + 40_000} / ${longueur}]` : '';
    return texte(`${JSON.stringify({ ...meta, extrait: undefined }, null, 1)}\n\n${t || '(aucun texte extrait)'}${suite}`);
  })
);

serveur.registerTool(
  'notifier',
  {
    title: 'Notification',
    description: "Dépose un message dans la boîte de l'Atelier (message du matin, rappel de forge, revue du dimanche). Court : ≤ 6 lignes.",
    inputSchema: { titre: z.string(), message: z.string(), niveau: z.enum(['info', 'rappel', 'alerte']).optional() }
  },
  sur(async (a) => texte(await appel('POST', '/notification', a)))
);

serveur.registerTool(
  'etat_grimoire',
  {
    title: 'État du grimoire',
    description: "Résumé calculé du grimoire : nombre de notions par état de forge, notions dues aujourd'hui, liens à réparer. Plus rapide que des grep.",
    inputSchema: {}
  },
  sur(async () => texte(await appel('GET', '/etat')))
);

await serveur.connect(new StdioServerTransport());
