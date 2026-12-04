import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';

// SQLite = index et historique d'affichage SEULEMENT. La vérité reste dans les fichiers Markdown
// (grimoire) et dans Hermes (sessions). Effacer ce fichier ne fait rien perdre d'essentiel.
const g = globalThis as unknown as { __atelierDb?: Database.Database };

export function db(): Database.Database {
  if (g.__atelierDb) return g.__atelierDb;
  fs.mkdirSync(config.data, { recursive: true });
  const d = new Database(path.join(config.data, 'atelier.db'));
  d.pragma('journal_mode = WAL');
  d.pragma('foreign_keys = ON');
  d.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY, titre TEXT NOT NULL, cree TEXT NOT NULL, maj TEXT NOT NULL,
      epinglee INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL, contenu TEXT NOT NULL, outils TEXT NOT NULL DEFAULT '[]',
      pieces TEXT NOT NULL DEFAULT '[]', cree TEXT NOT NULL, statut TEXT NOT NULL DEFAULT 'ok'
    );
    CREATE INDEX IF NOT EXISTS messages_conv ON messages(conversation, id);
    -- Identifiants côté Hermes (sessions, réponses stockées) d'une séance : pour l'effacer aussi chez Hermes.
    CREATE TABLE IF NOT EXISTS hermes_refs (
      conversation TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      genre TEXT NOT NULL, ref TEXT NOT NULL, PRIMARY KEY (conversation, genre, ref)
    );
    CREATE TABLE IF NOT EXISTS depots (
      id TEXT PRIMARY KEY, nom TEXT NOT NULL, type TEXT NOT NULL, genre TEXT NOT NULL,
      taille INTEGER NOT NULL, chemin TEXT NOT NULL, chemin_texte TEXT, extrait TEXT NOT NULL DEFAULT '',
      pages INTEGER, note TEXT NOT NULL DEFAULT '', cree TEXT NOT NULL, lu INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT, titre TEXT NOT NULL, message TEXT NOT NULL,
      niveau TEXT NOT NULL DEFAULT 'info', cree TEXT NOT NULL, lue INTEGER NOT NULL DEFAULT 0
    );
    -- Réglages de l'interface (pastilles vues, préférences), partagés entre appareils.
    CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
    CREATE VIRTUAL TABLE IF NOT EXISTS recherche USING fts5(
      genre UNINDEXED, ref UNINDEXED, titre, contenu, tokenize = 'unicode61 remove_diacritics 2'
    );
    -- Brouillons de notions : Merlin ne sait QUE proposer une entrée ici (notion_proposer).
    -- Seule l'approbation de Pat (approuverBrouillon) écrit le vrai fichier du grimoire.
    -- explication_brouillon = la version de Merlin (jamais committée telle quelle, sert de repère) ;
    -- explication_pat = NULL jusqu'à ce que Pat écrive/édite la sienne, qui seule part dans le fichier final.
    CREATE TABLE IF NOT EXISTS brouillons (
      id TEXT PRIMARY KEY,
      notion_cible TEXT,
      titre_propose TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'notion',
      cours TEXT NOT NULL DEFAULT '',
      explication_brouillon TEXT NOT NULL DEFAULT '',
      explication_pat TEXT,
      decoule_de TEXT NOT NULL DEFAULT '[]',
      mene_a TEXT NOT NULL DEFAULT '[]',
      pieges TEXT NOT NULL DEFAULT '[]',
      lacunes TEXT NOT NULL DEFAULT '[]',
      statut TEXT NOT NULL DEFAULT 'attente',
      cree TEXT NOT NULL,
      decide TEXT
    );
  `);
  // Migrations douces
  const colonnes = (d.prepare('PRAGMA table_info(messages)').all() as { name: string }[]).map((c) => c.name);
  // Ce que Merlin a montré pendant ce tour (QCM, simulations, notions, progression) : survit au rechargement.
  if (!colonnes.includes('extras')) d.exec("ALTER TABLE messages ADD COLUMN extras TEXT NOT NULL DEFAULT '{}'");
  // Session Hermes de la séance (flux de session : approbations, questions, déroulé) et réglages de commandes.
  const colConv = (d.prepare('PRAGMA table_info(conversations)').all() as { name: string }[]).map((c) => c.name);
  // note_hermes : ce que Merlin doit savoir au prochain tour (message retiré ou réécrit par Pat)
  for (const c of ['session_hermes', 'modele', 'fournisseur', 'raisonnement', 'note_hermes'])
    if (!colConv.includes(c)) d.exec(`ALTER TABLE conversations ADD COLUMN ${c} TEXT`);
  g.__atelierDb = d;
  return d;
}

export function lireReglage<T>(cle: string, defaut: T): T {
  const r = db().prepare('SELECT valeur FROM reglages WHERE cle = ?').get(cle) as { valeur: string } | undefined;
  if (!r) return defaut;
  try {
    return JSON.parse(r.valeur) as T;
  } catch {
    return defaut;
  }
}

export function ecrireReglage(cle: string, valeur: unknown) {
  db().prepare('INSERT INTO reglages (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(cle, JSON.stringify(valeur));
}
