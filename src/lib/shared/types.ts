// Types partagés entre serveur, navigateur et serveur MCP.

export type EtatForge = 'neuve' | 'fragile' | 'solide' | 'maîtrisée';
export const ETATS_FORGE: EtatForge[] = ['neuve', 'fragile', 'solide', 'maîtrisée'];

export interface Piege {
  date: string; // AAAA-MM-JJ (ou '' si absent)
  contexte: string; // « leçon », « forge »…
  texte: string;
}

export interface Notion {
  slug: string; // nom de fichier sans .md
  chemin: string; // relatif au grimoire
  titre: string; // l'affirmation (H1)
  type: 'notion' | 'fondation' | string;
  cours: string;
  seance: string;
  forge: EtatForge | string;
  derniereForge: string;
  prochaineForge: string;
  /** Chaque groupe = un raisonnement : ces notions, ensemble, impliquent celle-ci. */
  decouleDe: string[][];
  meneA: string[];
  pieges: Piege[];
  corps: string; // markdown complet (sans frontmatter)
  explication: string; // texte avant la première section ##
  lignes: number;
  modifie: number; // mtime ms
}

export interface Seance {
  slug: string;
  chemin: string;
  date: string;
  sujet: string;
  type: string; // leçon | forge
  quete: string;
  notions: string[];
  retour: string;
  corps: string;
  modifie: number;
}

export interface SectionAccueil {
  session: string; // « Session 1 · Automne 2026 » ou « Quêtes libres »
  titre: string; // « MTH1008 · Algèbre linéaire appliquée »
  code: string; // « MTH1008 » ou le titre
  notions: string[];
}

export interface Anomalie {
  gravite: 'info' | 'attention' | 'erreur';
  slug?: string;
  message: string;
}

export interface ResumeGrimoire {
  aujourdhui: string;
  total: number;
  parEtat: Record<string, number>;
  dues: Notion[];
  enRetard: number;
  parCours: { cours: string; total: number; parEtat: Record<string, number> }[];
  calendrier: { date: string; n: number }[];
  piegesRecents: (Piege & { slug: string; titre: string })[];
  seancesRecentes: Seance[];
  anomalies: Anomalie[];
}

export interface Simulation {
  slug: string;
  titre: string;
  description: string;
  mode: 'composant' | 'html';
  composant?: string;
  params?: Record<string, unknown>;
  html?: string;
  notions: string[];
  cree: string; // ISO
  auteur: string; // merlin | pat
}

/**
 * Un brouillon de notion : ce que Merlin propose après avoir sondé Pat. Rien ici n'est écrit
 * dans le grimoire — seule l'approbation de Pat (explicationPat relue/réécrite par lui,
 * liens confirmés) produit le vrai fichier .md.
 */
export interface Brouillon {
  id: string;
  notionCible: string | null; // slug existant si on complète une notion, sinon null (nouvelle)
  titrePropose: string;
  type: string;
  cours: string;
  explicationBrouillon: string; // la version de Merlin : un repère, jamais committée telle quelle
  explicationPat: string | null; // la version de Pat, seule committée ; null tant qu'il n'a pas écrit la sienne
  decouleDe: string[][];
  meneA: string[];
  pieges: { texte: string }[];
  lacunes: string[]; // ce que Merlin a flagué comme manquant dans l'explication de Pat
  statut: 'attente' | 'approuve' | 'rejete';
  cree: string;
  decide: string | null;
}

export interface Depot {
  id: string;
  nom: string;
  type: string; // mime
  genre: 'image' | 'pdf' | 'code' | 'texte' | 'autre';
  taille: number;
  chemin: string; // absolu, sur le serveur
  cheminTexte: string | null; // texte extrait (absolu)
  extrait: string; // début du texte, pour l'aperçu
  pages: number | null;
  note: string;
  cree: string;
  lu: number; // 0 / 1 : Merlin l'a-t-il consulté ?
}

/** Événements poussés au navigateur (SSE) */
export type Evenement =
  | { type: 'grimoire'; chemin: string }
  | { type: 'afficher'; conversation?: string; cible: Cible }
  | { type: 'qcm'; conversation?: string; question: string; options: string[]; jeNeSaisPas: boolean; confiance: boolean }
  | { type: 'progression'; conversation?: string; etape: number; total: number; nom: string }
  | { type: 'notification'; titre: string; message: string; niveau?: 'info' | 'rappel' | 'alerte' }
  | { type: 'simulation'; slug: string }
  | { type: 'depot'; id: string };

export type Cible =
  | { genre: 'simulation'; slug: string; titre?: string }
  | { genre: 'notion'; slug: string }
  | { genre: 'depot'; id: string; titre?: string }
  | { genre: 'seance'; slug: string }
  | { genre: 'markdown'; titre: string; contenu: string };

export interface QcmChat {
  question: string;
  options: { lettre: string; texte: string }[];
  /** barre de confiance demandée (Merlin peut l'omettre) */
  confiance: boolean;
}

/**
 * Une étape du travail de Merlin pendant un tour : ce qu'il pense, les outils qu'il lance,
 * ce qu'il demande (approbation d'une commande, question) et les problèmes. Gardé avec le message.
 */
export type Etape =
  | { genre: 'pensee'; texte: string }
  | { genre: 'commentaire'; texte: string }
  | { genre: 'outil'; id: string; brut: string; nom: string; resume: string; etat: 'encours' | 'ok' | 'echec'; detail?: string }
  | {
      genre: 'approbation';
      id: string;
      commande: string;
      description: string;
      choix: string[];
      etat: 'attente' | 'envoi' | 'accordee' | 'refusee' | 'expiree';
      reponse?: string;
    }
  | { genre: 'question'; id: string; question: string; options: string[]; etat: 'attente' | 'envoi' | 'repondue' | 'expiree'; reponse?: string }
  | { genre: 'alerte'; texte: string };

/** Ce que Merlin a montré pendant un tour (outils mcp_atelier_*), gardé avec son message */
export interface ExtrasMessage {
  qcm?: QcmChat;
  cibles?: Cible[];
  progression?: { etape: number; total: number; nom: string };
  /** le déroulé du tour (raisonnement, outils, demandes, problèmes) */
  deroule?: Etape[];
  /** modèle qui a répondu, et consommation du tour */
  modele?: string;
  usage?: { entree?: number; sortie?: number; cache?: number; cout?: number };
}

export interface MessageChat {
  id: number;
  conversation: string;
  role: 'user' | 'assistant';
  contenu: string;
  outils: { nom: string; resume: string }[];
  pieces: { id: string; nom: string; genre: string }[];
  cree: string;
  statut: 'ok' | 'erreur' | 'interrompu' | 'incomplet';
  extras?: ExtrasMessage;
}

export interface Conversation {
  id: string;
  titre: string;
  cree: string;
  maj: string;
  epinglee: number;
  /** session Hermes de la séance, et réglages choisis par les commandes (/model, /reasoning) */
  session_hermes?: string | null;
  modele?: string | null;
  fournisseur?: string | null;
  raisonnement?: string | null;
}
