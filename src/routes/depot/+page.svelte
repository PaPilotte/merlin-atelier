<script lang="ts">
  import { invalidateAll, goto } from '$app/navigation';
  import { page } from '$app/state';
  import Icone from '#lib/components/Icone.svelte';
  import { api, dateRelative, taille } from '#lib/client/api.ts';
  import { toast } from '#lib/client/direct.svelte.ts';
  import type { Depot } from '#lib/shared/types.ts';

  let { data } = $props();
  let genre = $state('');
  let survol = $state(false);
  let enCours = $state(0);
  let note = $state('');
  let input: HTMLInputElement;
  const selId = $derived(page.url.searchParams.get('id'));
  let detail = $state<(Depot & { texte: string }) | null>(null);
  let noteDetail = $state('');

  const liste = $derived(data.depots.filter((d) => !genre || d.genre === genre));
  const genres = [
    { v: '', l: 'Tout' },
    { v: 'image', l: 'Photos' },
    { v: 'pdf', l: 'PDF' },
    { v: 'code', l: 'Code' },
    { v: 'texte', l: 'Texte' }
  ];

  $effect(() => {
    const id = selId;
    detail = null;
    if (id) api<Depot & { texte: string }>(`/api/depot/${id}`).then((d) => { detail = d; noteDetail = d.note; }).catch(() => {});
  });

  async function televerser(fichiers: FileList | File[]) {
    const fd = new FormData();
    const l = [...fichiers];
    if (!l.length) return;
    l.forEach((f) => fd.append('fichier', f));
    fd.append('note', note);
    enCours = l.length;
    try {
      const r = await fetch('/api/depot', { method: 'POST', body: fd });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message ?? r.statusText);
      toast(`${l.length} fichier${l.length > 1 ? 's' : ''} déposé${l.length > 1 ? 's' : ''}`, 'Merlin peut les lire (outil mcp_atelier_depots).');
      note = '';
      invalidateAll();
    } catch (e) {
      toast('Échec', (e as Error).message, 'alerte');
    } finally {
      enCours = 0;
    }
  }
  async function enregistrerNote() {
    if (!detail) return;
    await api(`/api/depot/${detail.id}`, { method: 'PATCH', json: { note: noteDetail } });
    toast('Note enregistrée');
    invalidateAll();
  }
  async function supprimer() {
    if (!detail || !confirm(`Supprimer « ${detail.nom} » du serveur ?`)) return;
    await api(`/api/depot/${detail.id}`, { method: 'DELETE' });
    goto('/depot');
    invalidateAll();
  }
  const icone = (g: string) => (g === 'image' ? 'image' : g === 'code' ? 'code' : 'fichier');
</script>

<svelte:window onpaste={(e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) televerser(f); }} />

<div class="page">
  <h1>Le dépôt</h1>
  <p class="muet">Photos de tes notes et exercices, PDF de cours, code. Tout est rangé dans <span class="mono">~/grimoire/depot/</span>, le texte des PDF est extrait et cherchable (Ctrl K), et Merlin y a accès.</p>

  <div
    class="zone carte"
    class:survol
    role="button"
    tabindex="0"
    onclick={() => input.click()}
    onkeydown={(e) => e.key === 'Enter' && input.click()}
    ondragover={(e) => { e.preventDefault(); survol = true; }}
    ondragleave={() => (survol = false)}
    ondrop={(e) => { e.preventDefault(); survol = false; if (e.dataTransfer?.files) televerser(e.dataTransfer.files); }}
  >
    <Icone nom="depot" taille={28} />
    <strong class="souris">{enCours ? `Téléversement de ${enCours} fichier(s)…` : 'Glisse, colle (Ctrl V) ou clique pour choisir'}</strong>
    <strong class="doigt">{enCours ? `Téléversement de ${enCours} fichier(s)…` : 'Touche pour photographier ta feuille ou choisir un fichier'}</strong>
    <span class="muet petit-texte souris">Sur téléphone : prends directement une photo de ta feuille.</span>
    <input bind:this={input} type="file" multiple hidden accept="image/*,.pdf,.py,.c,.h,.cpp,.hpp,.java,.js,.ts,.vhd,.vhdl,.v,.sv,.asm,.s,.txt,.md,.csv,.json,.ipynb,.kicad_sch" onchange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) televerser(f); }} />
  </div>
  <input class="champ note" placeholder="Note pour Merlin (optionnel) : « exercice 3 du labo 4, je bloque à la ligne 12 »" bind:value={note} />

  <div class="puces defile-x">
    {#each genres as g}<button class="puce" class:on={genre === g.v} onclick={() => (genre = g.v)}>{g.l}</button>{/each}
  </div>

  <div class="contenu" class:avec-detail={!!selId}>
    <div class="grille">
      {#each liste as d (d.id)}
        <a class="tuile carte" class:sel={d.id === selId} href="/depot?id={d.id}">
          {#if d.genre === 'image'}
            <img src="/api/depot/{d.id}/mini?l=360" alt={d.nom} loading="lazy" />
          {:else}
            <div class="ext"><Icone nom={icone(d.genre)} taille={26} /><span class="extrait">{d.extrait.slice(0, 160)}</span></div>
          {/if}
          <div class="meta">
            <span class="nom">{d.nom}</span>
            <span class="muet petit-texte">{dateRelative(d.cree)} · {taille(d.taille)}{d.pages ? ` · ${d.pages} p.` : ''}</span>
            {#if !d.lu}<span class="nonlu" title="Merlin ne l'a pas encore consulté">nouveau</span>{/if}
          </div>
        </a>
      {:else}
        <p class="vide">Rien ici pour l'instant.</p>
      {/each}
    </div>

    {#if detail}
      <a class="voile voile-detail" href="/depot" aria-label="Fermer" tabindex="-1"></a>
      <aside class="detail carte">
        <div class="ligne">
          <h2>{detail.nom}</h2>
          <span class="espace"></span>
          <a class="bouton petit discret" href="/depot" aria-label="Fermer"><Icone nom="fermer" taille={16} /></a>
        </div>
        <p class="muet petit-texte mono chemin">{detail.chemin}</p>
        {#if detail.genre === 'image'}<img class="apercu" src="/api/depot/{detail.id}/fichier" alt={detail.nom} />
        {:else if detail.genre === 'pdf'}<iframe class="apercu pdf" src="/api/depot/{detail.id}/fichier" title={detail.nom}></iframe>
        {:else}<pre class="texte">{detail.texte.slice(0, 20000)}</pre>{/if}
        <label class="petit-texte">Note pour Merlin
          <textarea class="champ" rows="2" bind:value={noteDetail}></textarea>
        </label>
        <div class="ligne actions">
          <button class="bouton petit" onclick={enregistrerNote} disabled={noteDetail === detail.note}>Enregistrer la note</button>
          <a class="bouton petit principal" href="/salle?nouvelle=1&piece={detail.id}"><Icone nom="salle" taille={15} /> Montrer à Merlin</a>
          <a class="bouton petit" href="/api/depot/{detail.id}/fichier?telecharger" download><Icone nom="depot" taille={15} /> Télécharger</a>
          <span class="espace"></span>
          <button class="bouton petit discret danger" onclick={supprimer}><Icone nom="poubelle" taille={15} /></button>
        </div>
      </aside>
    {/if}
  </div>
</div>

<style>
  .page {
    max-width: 1280px;
    margin: 0 auto;
    padding: 1.6rem 1.4rem 3rem;
  }
  .zone {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: 1.6rem;
    border: 2px dashed var(--bord-fort);
    cursor: pointer;
    color: var(--encre-2);
    box-shadow: none;
  }
  .doigt,
  .voile-detail {
    display: none;
  }
  @media (hover: none) and (pointer: coarse) {
    .souris {
      display: none;
    }
    .doigt {
      display: block;
      text-align: center;
    }
  }
  .zone.survol {
    border-color: var(--accent);
    background: var(--accent-doux);
  }
  .note {
    margin-top: 0.5rem;
  }
  .puces {
    display: flex;
    gap: 0.3rem;
    margin: 1rem 0;
  }
  .puce {
    padding: 0.2em 0.7em;
    border-radius: 999px;
    border: 1px solid var(--bord);
    background: var(--surface);
    font-size: 0.82rem;
    cursor: pointer;
    color: var(--encre-2);
  }
  .puce.on {
    background: var(--accent-doux);
    border-color: var(--accent);
    color: var(--accent-encre);
  }
  .contenu {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1rem;
    align-items: start;
  }
  .contenu.avec-detail {
    grid-template-columns: minmax(0, 1fr) minmax(320px, 46%);
  }
  .grille {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 0.7rem;
  }
  .tuile {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    text-decoration: none;
    color: var(--encre);
    position: relative;
  }
  .tuile.sel,
  .tuile:hover {
    border-color: var(--accent);
  }
  .tuile img {
    width: 100%;
    aspect-ratio: 4/3;
    object-fit: cover;
    background: var(--fond-2);
  }
  .ext {
    aspect-ratio: 4/3;
    padding: 0.6rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    background: var(--surface-2);
    color: var(--encre-3);
    overflow: hidden;
  }
  .extrait {
    font-family: var(--police-mono);
    font-size: 0.65rem;
    line-height: 1.35;
    white-space: pre-wrap;
  }
  .meta {
    padding: 0.45rem 0.6rem;
    display: flex;
    flex-direction: column;
  }
  .nom {
    font-size: 0.86rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nonlu {
    position: absolute;
    top: 0.4rem;
    right: 0.4rem;
    background: var(--or);
    color: #fff;
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.05rem 0.4rem;
    border-radius: 999px;
  }
  .detail {
    padding: 1rem;
    position: sticky;
    top: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    max-height: calc(100dvh - 2rem);
    overflow-y: auto;
  }
  .detail h2 {
    margin: 0;
    font-size: 1.05rem;
    overflow-wrap: anywhere;
  }
  .chemin {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .apercu {
    max-width: 100%;
    border-radius: var(--r-petit);
  }
  .pdf {
    width: 100%;
    height: 60vh;
    border: 1px solid var(--bord);
  }
  .texte {
    font-family: var(--police-mono);
    font-size: 0.78rem;
    white-space: pre-wrap;
    background: var(--surface-2);
    padding: 0.7rem;
    border-radius: var(--r-petit);
    max-height: 50vh;
    overflow: auto;
    margin: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .actions {
    flex-wrap: wrap;
  }
  @media (max-width: 860px) {
    .contenu.avec-detail {
      grid-template-columns: 1fr;
    }
    .detail {
      position: fixed;
      inset: calc(env(safe-area-inset-top) + 2.5rem) 0 var(--bas-mobile) 0;
      z-index: 30;
      max-height: none;
      border-radius: 18px 18px 0 0;
      box-shadow: var(--ombre-forte);
      overscroll-behavior: contain;
      animation: monte 0.22s ease-out;
    }
    .voile-detail {
      display: block;
      z-index: 29;
    }
    .page {
      padding: 1.1rem 0.75rem 2rem;
    }
    .grille {
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 0.5rem;
    }
    .zone {
      padding: 1.3rem 1rem;
    }
  }
</style>
