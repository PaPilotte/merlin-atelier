<script lang="ts">
  // L'aide-mémoire d'un royaume : la carte, mais à plat, pour l'avoir sous les yeux pendant un exercice.
  // Par région puis par thème : l'idée-clef (formule), les notions dans l'ordre de leurs prérequis,
  // les pièges déjà vus, et les paires de notions à ne pas confondre.
  import Markdown from '#lib/components/Markdown.svelte';
  import type { DomaineCarte, NoeudCarte } from '#lib/shared/types.ts';

  let { domaine, selection = null, surChoix }: { domaine: DomaineCarte; selection?: string | null; surChoix: (id: string) => void } = $props();

  const parId = $derived(new Map(domaine.noeuds.map((n) => [n.id, n])));
  const regions = $derived(domaine.noeuds.filter((n) => n.genre === 'region'));
  const themesLibres = $derived(domaine.noeuds.filter((n) => n.genre === 'theme' && n.parent === null));
  const sections = $derived<{ region: NoeudCarte | null; themes: NoeudCarte[] }[]>([
    ...regions.map((r) => ({ region: r, themes: r.enfants.map((t) => parId.get(t)!).filter(Boolean) })),
    ...(themesLibres.length ? [{ region: null, themes: themesLibres }] : [])
  ]);
  const notions = (t: NoeudCarte) => t.enfants.map((s) => parId.get(s)!).filter(Boolean);
  const premissesDe = (slug: string) => domaine.raisonnements.filter((r) => r.conclusion === slug);
  const formule = (f: string) => (f.includes('$') ? f : `$${f}$`);
  const confusionsAvecThemes = $derived(
    domaine.confusions.map((c) => ({ ...c, na: parId.get(c.a), nb: parId.get(c.b) })).filter((c) => c.na && c.nb)
  );
  let ouvertes = $state<Set<string>>(new Set());
  const basculer = (id: string) => {
    const s = new Set(ouvertes);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    ouvertes = s;
  };
</script>

<div class="memo">
  <div class="entete">
    <h2><span class="emb" style="color: {domaine.couleur}">{domaine.embleme}</span> {domaine.royaume || domaine.titre}</h2>
    <p class="muet">Aide-mémoire · {domaine.titre}. Touche une notion pour la voir sur la carte, le « + » pour son énoncé complet.</p>
  </div>

  {#each sections as s}
    {#if s.region}
      <h3 class="region"><span class="emb">{s.region.embleme}</span> {s.region.titre}</h3>
      {#if s.region.essence}<p class="muet essence">{s.region.essence}</p>{/if}
    {/if}
    <div class="grille">
      {#each s.themes as t}
        <section class="theme carte">
          <header>
            <span class="emb">{t.embleme}</span>
            <h4>{t.titre}</h4>
          </header>
          {#if t.essence}<p class="essence">{t.essence}</p>{/if}
          {#if t.formule}<div class="formule"><Markdown source={formule(t.formule)} /></div>{/if}
          <ol>
            {#each notions(t) as n}
              <li class:sel={selection === n.id}>
                <div class="rang">
                  <button class="nom" onclick={() => surChoix(n.id)}>
                    <span class="point forge-{n.forge}" title={n.forge}></span>
                    <span>{n.nom}</span>
                    {#if n.type === 'fondation'}<small class="muet" title="posée sans démonstration">fondation</small>{/if}
                    {#if n.pieges}<span class="flag" title="{n.pieges} piège(s) vu(s)">⚑{n.pieges}</span>{/if}
                    {#if n.due}<span class="due" title="à forger"></span>{/if}
                  </button>
                  <button class="plus" onclick={() => basculer(n.id)} aria-expanded={ouvertes.has(n.id)} aria-label="Énoncé complet">{ouvertes.has(n.id) ? '−' : '+'}</button>
                </div>
                {#if ouvertes.has(n.id)}
                  <div class="detail">
                    <Markdown source={n.titre} />
                    {#each premissesDe(n.id) as r}
                      <p class="muet petit-texte">vient de : {r.premisses.map((p) => parId.get(p)?.nom ?? p).join(' + ')}</p>
                    {/each}
                  </div>
                {/if}
              </li>
            {/each}
          </ol>
        </section>
      {/each}
    </div>
  {/each}

  {#if confusionsAvecThemes.length}
    <h3 class="region"><span class="emb">≠</span> À ne pas confondre</h3>
    <p class="muet essence">Tirées de tes vraies erreurs.</p>
    <div class="confusions">
      {#each confusionsAvecThemes as c}
        <div class="paire carte">
          <div class="deux">
            <button onclick={() => surChoix(c.a)}>{c.na!.nom}</button>
            <span class="neq">≠</span>
            <button onclick={() => surChoix(c.b)}>{c.nb!.nom}</button>
          </div>
          <p>{c.note}</p>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .memo {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.4rem 4rem;
    max-width: 1200px;
    margin: 0 auto;
    width: 100%;
  }
  .entete h2 {
    margin: 0.2rem 0;
  }
  .emb {
    font-family: var(--police-titre);
    color: var(--accent);
  }
  .region {
    margin: 1.8rem 0 0.1rem;
    font-size: 1.35rem;
    border-bottom: 1px solid var(--bord);
    padding-bottom: 0.25rem;
  }
  .essence {
    margin: 0.3rem 0 0.8rem;
  }
  .grille {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
    gap: 0.9rem;
    align-items: start;
    margin-top: 0.7rem;
  }
  .theme {
    padding: 0.8rem 0.95rem 0.5rem;
  }
  .theme header {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }
  .theme h4 {
    margin: 0;
    font-size: 1.1rem;
  }
  .theme .essence {
    font-size: 0.88rem;
    color: var(--encre-2);
    margin: 0.2rem 0 0.5rem;
  }
  .formule {
    padding: 0.1rem 0.6rem;
    margin-bottom: 0.5rem;
    background: var(--surface-2);
    border-left: 3px solid var(--or);
    border-radius: var(--r-petit);
    overflow-x: auto;
    font-size: 0.95rem;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    border-top: 1px solid var(--bord);
  }
  li.sel {
    background: var(--accent-doux);
  }
  .rang {
    display: flex;
    align-items: center;
  }
  .nom {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    text-align: left;
    padding: 0.4rem 0.1rem;
    border: none;
    background: none;
    cursor: pointer;
    color: var(--encre);
    font-size: 0.93rem;
  }
  .nom:hover span:not(.point) {
    color: var(--accent-encre);
  }
  .plus {
    width: 1.6rem;
    height: 1.6rem;
    border: none;
    background: none;
    color: var(--encre-3);
    cursor: pointer;
    font-size: 1rem;
  }
  .detail {
    padding: 0 0.2rem 0.5rem 1.1rem;
    font-size: 0.9rem;
  }
  .detail :global(p) {
    margin: 0.15rem 0;
  }
  .point {
    width: 0.62em;
    height: 0.62em;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--f-fantome);
  }
  .point.forge-neuve {
    background: var(--f-neuve);
  }
  .point.forge-fragile {
    background: var(--f-fragile);
  }
  .point.forge-solide {
    background: var(--f-solide);
  }
  .point.forge-maîtrisée {
    background: var(--f-maitrisee);
  }
  .flag {
    margin-left: auto;
    font-size: 0.72rem;
    font-weight: 700;
    color: #fff;
    background: var(--f-fragile);
    border-radius: 999px;
    padding: 0 0.4em;
  }
  .due {
    width: 0.7em;
    height: 0.7em;
    border: 2px dashed var(--accent);
    border-radius: 50%;
  }
  .confusions {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
    gap: 0.8rem;
  }
  .paire {
    padding: 0.7rem 0.9rem;
    border-style: dashed;
    border-color: color-mix(in srgb, var(--f-fragile) 50%, var(--bord));
  }
  .paire p {
    margin: 0.4rem 0 0;
    font-size: 0.9rem;
    color: var(--encre-2);
  }
  .deux {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .deux button {
    border: 1px solid var(--bord);
    background: var(--surface-2);
    border-radius: 999px;
    padding: 0.15em 0.7em;
    cursor: pointer;
    color: var(--encre);
    font-size: 0.9rem;
  }
  .neq {
    color: var(--f-fragile);
    font-weight: 700;
  }
  @media print {
    .plus {
      display: none;
    }
  }
</style>
