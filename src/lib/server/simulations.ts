// Simulations : ~/grimoire/simulations/<slug>.json (+ <slug>.html en mode HTML libre).
// Des fichiers lisibles, versionnés avec le grimoire, que Merlin ou Pat peuvent rejouer.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { dossiers, aujourdhui } from './config.ts';
import { emettre } from './bus.ts';
import { commiter } from './git.ts';
import { slugifier } from './grimoire-parse.ts';
import { COMPOSANTS } from '#lib/shared/composants.ts';
import type { Simulation } from '#lib/shared/types.ts';

export function listerSimulations(): Simulation[] {
  const dir = dossiers.simulations;
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => lireSimulation(f.slice(0, -5)))
    .filter((s): s is Simulation => !!s)
    .sort((a, b) => b.cree.localeCompare(a.cree));
}

export function lireSimulation(slug: string): Simulation | null {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  const abs = path.join(dossiers.simulations, `${slug}.json`);
  if (!fs.existsSync(abs)) return null;
  try {
    const s = JSON.parse(fs.readFileSync(abs, 'utf8')) as Simulation;
    s.slug = slug;
    if (s.mode === 'html') {
      const h = path.join(dossiers.simulations, `${slug}.html`);
      s.html = fs.existsSync(h) ? fs.readFileSync(h, 'utf8') : s.html ?? '';
    }
    s.notions ??= [];
    return s;
  } catch {
    return null;
  }
}

export interface EntreeSimulation {
  titre: string;
  description?: string;
  mode: 'composant' | 'html';
  composant?: string;
  params?: Record<string, unknown>;
  html?: string;
  notions?: string[];
  slug?: string;
  auteur?: string;
}

export async function enregistrerSimulation(e: EntreeSimulation): Promise<Simulation> {
  if (!e.titre?.trim()) throw new Error('titre requis');
  if (e.mode === 'composant') {
    if (!e.composant || !COMPOSANTS[e.composant])
      throw new Error(`composant inconnu « ${e.composant} ». Disponibles : ${Object.keys(COMPOSANTS).join(', ')}`);
  } else if (e.mode === 'html') {
    if (!e.html || e.html.length < 20) throw new Error('html requis (document complet ou fragment)');
    if (e.html.length > 400_000) throw new Error('html trop long (max 400 ko)');
  } else throw new Error("mode doit être 'composant' ou 'html'");

  await fsp.mkdir(dossiers.simulations, { recursive: true });
  let slug = e.slug && /^[a-z0-9-]+$/.test(e.slug) ? e.slug : slugifier(e.titre) || 'simulation';
  if (!e.slug) {
    let i = 2;
    const base = slug;
    while (fs.existsSync(path.join(dossiers.simulations, `${slug}.json`))) slug = `${base}-${i++}`;
  }
  const existante = lireSimulation(slug);
  const s: Simulation = {
    slug,
    titre: e.titre.trim(),
    description: e.description?.trim() ?? '',
    mode: e.mode,
    composant: e.mode === 'composant' ? e.composant : undefined,
    params: e.mode === 'composant' ? e.params ?? {} : undefined,
    notions: e.notions ?? [],
    cree: existante?.cree ?? new Date().toISOString(),
    auteur: e.auteur ?? 'merlin'
  };
  const meta = { ...s } as Partial<Simulation>;
  delete meta.slug;
  await fsp.writeFile(path.join(dossiers.simulations, `${slug}.json`), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  if (e.mode === 'html') await fsp.writeFile(path.join(dossiers.simulations, `${slug}.html`), e.html!, 'utf8');
  await commiter(`simulations/${slug}.json`, `Simulation « ${s.titre} » (${aujourdhui()})`);
  if (e.mode === 'html') await commiter(`simulations/${slug}.html`, `Simulation « ${s.titre} » (html)`);
  emettre({ type: 'simulation', slug });
  return { ...s, html: e.html };
}

export async function supprimerSimulation(slug: string) {
  if (!/^[a-z0-9-]+$/.test(slug)) return;
  for (const ext of ['json', 'html']) {
    const p = path.join(dossiers.simulations, `${slug}.${ext}`);
    if (fs.existsSync(p)) await fsp.unlink(p);
  }
  emettre({ type: 'simulation', slug });
}

/**
 * Document isolé pour une simulation HTML libre. Rendu dans un iframe sandbox="allow-scripts"
 * (origine opaque : aucun accès aux cookies, à l'API ni au grimoire). La CSP coupe le réseau,
 * sauf les bibliothèques des CDN connus.
 */
export function documentIsole(html: string): string {
  const csp =
    "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com; " +
    "style-src 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src https://fonts.gstatic.com https://cdn.jsdelivr.net; " +
    "img-src data: blob:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";
  const tete = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>:root{color-scheme:light dark}body{margin:0;font-family:system-ui,sans-serif}</style>`;
  // La CSP doit être le PREMIER élément du <head>, sinon des scripts placés avant y échapperaient.
  if (/<head(\s[^>]*)?>/i.test(html)) return html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${tete}`);
  if (/<html(\s[^>]*)?>/i.test(html)) return html.replace(/<html(\s[^>]*)?>/i, (m) => `${m}<head>${tete}</head>`);
  return `<!doctype html><html lang="fr"><head>${tete}</head><body>${html}</body></html>`;
}
