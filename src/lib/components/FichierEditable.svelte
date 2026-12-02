<script lang="ts">
  // Un fichier Markdown lisible ET modifiable, avec détection de conflit (si Merlin écrit en même temps)
  // et historique git pour les fichiers du grimoire.
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import Editeur from './Editeur.svelte';
  import Markdown from './Markdown.svelte';
  import Icone from './Icone.svelte';
  import { api, dateRelative } from '#lib/client/api.ts';
  import { surGrimoire, toast } from '#lib/client/direct.svelte.ts';

  let {
    f,
    source = 'grimoire',
    lecture,
    existants,
    titres,
    avertissement = '',
    historique = true
  }: {
    f: string;
    source?: 'grimoire' | 'profil';
    lecture?: Snippet<[string]>;
    existants?: Set<string>;
    titres?: Record<string, string>;
    avertissement?: string;
    historique?: boolean;
  } = $props();

  const url = $derived(source === 'grimoire' ? '/api/fichier' : '/api/profil');
  let contenu = $state('');
  let brouillon = $state('');
  let base = $state<number | null>(null);
  let mode = $state<'lire' | 'ecrire' | 'histoire'>('lire');
  let conflit = $state(false);
  let enCours = $state(false);
  let versions = $state<{ hash: string; date: string; auteur: string; message: string }[]>([]);
  let diff = $state<{ hash: string; texte: string } | null>(null);
  const modifie = $derived(mode === 'ecrire' && brouillon !== contenu);

  async function charger() {
    try {
      const r = await api<{ contenu: string; modifie: number }>(`${url}?f=${encodeURIComponent(f)}`);
      contenu = r.contenu;
      base = r.modifie;
      if (mode !== 'ecrire') brouillon = r.contenu;
      else if (brouillon !== contenu) conflit = true;
    } catch (e) {
      toast('Lecture impossible', (e as Error).message, 'alerte');
    }
  }

  async function enregistrer(forcer = false) {
    enCours = true;
    try {
      const r = await api<{ modifie: number }>(url, { method: 'PUT', json: { f, contenu: brouillon, base: forcer ? null : base } });
      base = r.modifie;
      contenu = brouillon;
      conflit = false;
      mode = 'lire';
      toast('Enregistré', source === 'profil' ? 'Merlin le verra au début de sa prochaine session.' : '');
      invalidateAll();
    } catch (e) {
      if ((e as { status?: number }).status === 409) conflit = true;
      else toast('Échec', (e as Error).message, 'alerte');
    } finally {
      enCours = false;
    }
  }

  async function voirHistoire() {
    mode = 'histoire';
    versions = await api<typeof versions>(`/api/histoire?f=${encodeURIComponent(f)}`).catch(() => []);
  }
  async function voirDiff(hash: string) {
    const r = await api<{ diff: string }>(`/api/histoire?f=${encodeURIComponent(f)}&h=${hash}`);
    diff = { hash, texte: r.diff };
  }

  $effect(() => {
    void f;
    mode = 'lire';
    charger();
  });
  onMount(() => surGrimoire(() => mode !== 'ecrire' && charger(), 300));
  // Ne pas perdre un brouillon par mégarde
  onMount(() => {
    const avant = (e: BeforeUnloadEvent) => {
      if (modifie) e.preventDefault();
    };
    window.addEventListener('beforeunload', avant);
    return () => window.removeEventListener('beforeunload', avant);
  });
</script>

<div class="fichier">
  <div class="barre-f">
    <span class="mono muet petit-texte chemin" title="{source === 'grimoire' ? '~/grimoire/' : '$HERMES_HOME/'}{f}">{source === 'grimoire' ? '~/grimoire/' : '$HERMES_HOME/'}{f}</span>
    <span class="espace"></span>
    {#if mode === 'ecrire'}
      <button class="bouton petit discret" onclick={() => { brouillon = contenu; mode = 'lire'; conflit = false; }}>Annuler</button>
      <button class="bouton petit principal" disabled={!modifie || enCours} onclick={() => enregistrer()}>Enregistrer <kbd>Ctrl S</kbd></button>
    {:else}
      {#if historique && source === 'grimoire'}
        <button class="bouton petit discret" class:actif={mode === 'histoire'} onclick={() => (mode === 'histoire' ? (mode = 'lire') : voirHistoire())}><Icone nom="histoire" taille={15} /> Historique</button>
      {/if}
      <button class="bouton petit" onclick={() => { brouillon = contenu; mode = 'ecrire'; }}><Icone nom="crayon" taille={15} /> Modifier</button>
    {/if}
  </div>

  {#if avertissement && mode === 'ecrire'}<p class="avert">{avertissement}</p>{/if}
  {#if conflit}
    <div class="conflit">
      <Icone nom="attention" />
      <span>Ce fichier vient d'être modifié ailleurs (sans doute par Merlin). Tes changements ne sont pas encore enregistrés.</span>
      <button class="bouton petit" onclick={() => { brouillon = contenu; conflit = false; }}>Prendre sa version</button>
      <button class="bouton petit danger" onclick={() => enregistrer(true)}>Garder la mienne</button>
    </div>
  {/if}

  {#if mode === 'ecrire'}
    <div class="zone-edition"><Editeur bind:valeur={brouillon} surEnregistrer={() => modifie && enregistrer()} /></div>
  {:else if mode === 'histoire'}
    <div class="histoire">
      {#each versions as v}
        <button class="version" class:sel={diff?.hash === v.hash} onclick={() => voirDiff(v.hash)}>
          <span class="mono">{v.hash}</span>
          <span class="msg">{v.message}</span>
          <span class="muet petit-texte">{v.auteur} · {dateRelative(v.date)}</span>
        </button>
      {:else}
        <p class="muet">Pas d'historique. Pour versionner le grimoire : <code>git init ~/grimoire</code> (l'Atelier commitera tes modifications).</p>
      {/each}
      {#if diff}
        <pre class="diff">{#each diff.texte.split('\n') as l}<span class={l.startsWith('+') && !l.startsWith('+++') ? 'plus' : l.startsWith('-') && !l.startsWith('---') ? 'moins' : l.startsWith('@@') ? 'zone' : ''}>{l}
</span>{/each}</pre>
      {/if}
    </div>
  {:else if lecture}
    {@render lecture(contenu)}
  {:else}
    <Markdown source={contenu} {existants} {titres} />
  {/if}
</div>

<style>
  .barre-f {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-bottom: 0.8rem;
    flex-wrap: wrap;
  }
  .chemin {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
    flex: 0 1 auto;
  }
  @media (max-width: 640px) {
    .chemin {
      flex-basis: 100%;
      font-size: 0.75rem;
    }
    .zone-edition {
      height: calc(var(--vh-visible, 100dvh) - var(--bas-mobile) - 9rem);
    }
    .version {
      grid-template-columns: 4.2rem minmax(0, 1fr);
    }
    .version > :last-child {
      grid-column: 2;
    }
  }
  .bouton.actif {
    background: var(--accent-doux);
  }
  .zone-edition {
    height: min(70vh, 720px);
  }
  .avert {
    padding: 0.5rem 0.75rem;
    background: var(--or-doux);
    border-radius: var(--r-petit);
    font-size: 0.88rem;
    margin: 0 0 0.6rem;
  }
  .conflit {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    padding: 0.6rem 0.8rem;
    margin-bottom: 0.7rem;
    background: var(--danger-doux);
    color: var(--danger);
    border-radius: var(--r-petit);
    font-size: 0.9rem;
  }
  .conflit span {
    flex: 1;
    min-width: 200px;
  }
  .version {
    display: grid;
    grid-template-columns: 5rem 1fr auto;
    gap: 0.6rem;
    width: 100%;
    text-align: left;
    padding: 0.45rem 0.6rem;
    border: none;
    border-bottom: 1px solid var(--bord);
    background: none;
    cursor: pointer;
    align-items: baseline;
  }
  .version.sel,
  .version:hover {
    background: var(--surface-2);
  }
  .msg {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .diff {
    margin-top: 0.8rem;
    padding: 0.8rem;
    background: var(--surface-2);
    border-radius: var(--r-petit);
    font-family: var(--police-mono);
    font-size: 0.8rem;
    overflow-x: auto;
    white-space: pre;
  }
  .diff .plus {
    color: var(--ok);
    background: color-mix(in srgb, var(--ok) 10%, transparent);
  }
  .diff .moins {
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }
  .diff .zone {
    color: var(--accent);
  }
</style>
