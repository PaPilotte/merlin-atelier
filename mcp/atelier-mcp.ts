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

const texte = (v: unknown) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v) }] });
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

const serveur = new McpServer({ name: 'atelier', version: '0.10.0' });

serveur.registerTool(
  'composants',
  {
    title: 'Composants de simulation',
    description: 'Sans `nom` : la liste des composants intégrés. Avec `nom` : ses paramètres et un exemple, à lire avant simulation_creer.',
    inputSchema: { nom: z.string().optional() }
  },
  sur(async (a) => texte(await appel('GET', `/composants${a.nom ? `?nom=${encodeURIComponent(a.nom)}` : ''}`)))
);

serveur.registerTool(
  'simulation_creer',
  {
    title: 'Créer et afficher une simulation',
    description:
      'Crée (ou modifie, même `slug`) une simulation interactive et l’affiche à côté du chat. `composant` : transformation-2d {matrice, masquer}, ' +
      'fonction {expressions:[{f}], parametres}, circuit-logique {entrees, sorties}, neurone-lif {courant_na, courant}, hopfield {motifs}, ' +
      'systeme-dynamique {dx, dy, parametres}, trace-code {code, etapes}. Sans `params` : l’exemple du composant ; détail : composants(nom). ' +
      'Sinon `html` autonome (aucun réseau ; bibliothèques via cdn.jsdelivr.net, cdnjs.cloudflare.com, unpkg.com).',
    inputSchema: {
      titre: z.string(),
      description: z.string().optional().describe('Quoi observer, quoi prédire'),
      composant: z.string().optional(),
      params: z.record(z.string(), z.any()).optional(),
      html: z.string().optional(),
      notions: z.array(z.string()).optional().describe('Slugs illustrés'),
      slug: z.string().optional(),
      afficher: z.boolean().optional().describe('Défaut : oui')
    }
  },
  sur(async (a) => {
    const mode = a.html ? 'html' : 'composant';
    const r = await appel('POST', '/simulations', { ...a, mode });
    const notes = (r.notes as string[] | undefined) ?? [];
    return texte(`Enregistrée : ${r.slug}${r.affichee ? ', affichée' : ''}.${notes.length ? ' ' + notes.join(' · ') : ''} Fais prédire avant de manipuler.`);
  })
);

serveur.registerTool(
  'simulations_lister',
  { title: 'Lister les simulations', description: 'Simulations existantes : slug, titre, notions.', inputSchema: {} },
  sur(async () => texte(await appel('GET', '/simulations')))
);

serveur.registerTool(
  'afficher',
  {
    title: 'Afficher dans le panneau',
    description: 'Ouvre dans le panneau à côté du chat : notion, simulation ou seance (+ slug), depot (+ id), markdown (+ titre, contenu).',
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
    description: 'QCM cliquable ; réponse « B · 70% · pensée » (« B · pensée » sans confiance). Écris aussi la question dans ton message.',
    inputSchema: {
      question: z.string(),
      options: z.array(z.string()).min(2).max(6).describe('Sans lettres'),
      je_ne_sais_pas: z.boolean().optional().describe('Défaut : oui'),
      confiance: z.boolean().optional().describe('Barre de confiance ; défaut : oui')
    }
  },
  sur(async (a) => texte(await appel('POST', '/qcm', a)))
);

serveur.registerTool(
  'progression',
  {
    title: 'Progression de la leçon',
    description: 'Barre de progression de la leçon (comme « 📍 3/7 · étape »).',
    inputSchema: { etape: z.number().int().min(0), total: z.number().int().min(1), nom: z.string() }
  },
  sur(async (a) => texte(await appel('POST', '/progression', a)))
);

serveur.registerTool(
  'depots',
  {
    title: 'Pièces déposées par Pat',
    description: 'Ce que Pat a déposé (photos, PDF, code) : id, nom, genre, chemin, lu.',
    inputSchema: {
      non_lus: z.boolean().optional(),
      depuis: z.string().optional().describe('Date ISO')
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
    description: 'Lit une pièce du dépôt. Image : te la montre. PDF, code, texte : 12 000 caractères à la fois (`debut` pour la suite ; `grep` sur le .txt si tu cherches un passage).',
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
    const { texte: t, longueur, fin } = info as Record<string, unknown>;
    const entete = `${info.nom} (${info.genre}${info.pages ? `, ${info.pages} p.` : ''}) · ${info.cheminTexte ?? info.chemin}${info.note ? ` · note de Pat : ${info.note}` : ''}`;
    const suite = Number(fin) < Number(longueur) ? `\n[… suite : debut=${fin} / ${longueur}]` : '';
    return texte(`${entete}\n\n${t || '(aucun texte extrait)'}${suite}`);
  })
);

serveur.registerTool(
  'notifier',
  {
    title: 'Notification',
    description: 'Message dans la boîte de l’Atelier (≤ 6 lignes).',
    inputSchema: { titre: z.string(), message: z.string(), niveau: z.enum(['info', 'rappel', 'alerte']).optional() }
  },
  sur(async (a) => texte(await appel('POST', '/notification', a)))
);

serveur.registerTool(
  'carte_savoir',
  {
    title: 'Carte du savoir',
    description:
      'Avant d’attaquer un sujet : ce que Pat sait autour (notions et états de forge, inférences ⇐ A + B, ce qu’elles débloquent, pièges, séances) et son bord de compréhension. `sujet` : mots, slug ou code de cours.',
    inputSchema: { sujet: z.string(), profondeur: z.number().int().min(1).max(4).optional().describe('Niveaux de prérequis ; défaut 2') }
  },
  sur(async (a) => texte(await appel('GET', `/carte?sujet=${encodeURIComponent(a.sujet)}${a.profondeur ? `&profondeur=${a.profondeur}` : ''}`)))
);

serveur.registerTool(
  'notion_proposer',
  {
    title: 'Proposer un brouillon de notion',
    description:
      "Le SEUL moyen de faire entrer une notion dans le grimoire : tu n'écris jamais notions/*.md toi-même. " +
      "Sonde Pat (« qu'est-ce qui compte ici, dans tes mots ? »), puis dépose ICI ta propre version (explication_brouillon) " +
      "comme repère de travail — jamais comme réponse finale. Pat l'ouvrira dans Grimoire → Brouillons pour écrire SA " +
      "version (effet de génération), organiser les liens sur la carte, et approuver. Sans son approbation, rien n'est écrit. " +
      "Si notion_cible est fourni, le brouillon complète une notion existante au lieu d'en créer une.",
    inputSchema: {
      titre_propose: z.string().describe("L'affirmation (deviendra le H1)"),
      explication_brouillon: z.string().describe('Ta proposition de repère, PAS la version finale : Pat doit la réécrire dans ses mots'),
      notion_cible: z.string().optional().describe('Slug existant à compléter, sinon nouvelle notion'),
      type: z.string().optional().describe('notion | fondation (défaut notion)'),
      cours: z.string().optional().describe('ex. MTH1008'),
      decoule_de: z.array(z.array(z.string())).optional().describe('Groupes de slugs prérequis ; un groupe = ces notions ENSEMBLE impliquent celle-ci'),
      mene_a: z.array(z.string()).optional().describe('Slugs que cette notion débloque'),
      pieges: z.array(z.object({ texte: z.string() })).optional().describe('Pièges suggérés, à valider par Pat'),
      lacunes: z.array(z.string()).optional().describe("Ce que l'explication de Pat n'a pas couvert, à lui signaler dans le chat (pas à combler toi-même)")
    }
  },
  sur(async (a) => {
    const r = await appel('POST', '/notion_proposer', a);
    return texte(`Brouillon déposé (${r.id}). Dis à Pat d'aller l'organiser dans Grimoire → Brouillons — n'écris pas sa synthèse pour lui, même en l'attendant.`);
  })
);

serveur.registerTool(
  'forge_resultat',
  {
    title: 'Enregistrer un résultat de forge',
    description:
      "Enregistre le résultat RÉEL d'une tentative de récupération en mémoire (jamais préventif, jamais si Pat n'a pas vraiment " +
      "essayé de répondre seul) : avance ou recule l'état de la notion et sa prochaine échéance. C'est ce qui rend la révision " +
      "espacée réelle au lieu d'une métadonnée jamais relue.",
    inputSchema: {
      slug: z.string(),
      resultat: z.enum(['reussie', 'aidee', 'ratee']).describe('reussie: seul et sûr · aidee: avec indice · ratee: incorrect')
    }
  },
  sur(async (a) => {
    const r = await appel('POST', '/forge_resultat', a);
    return texte(`${r.slug} → ${r.forge}, prochaine le ${r.prochaine_forge}.`);
  })
);

serveur.registerTool(
  'etat_grimoire',
  {
    title: 'État du grimoire',
    description: 'Résumé du grimoire : états de forge, notions dues, liens à réparer. Moins cher que des grep.',
    inputSchema: {}
  },
  sur(async () => texte(await appel('GET', '/etat')))
);

await serveur.connect(new StdioServerTransport());
