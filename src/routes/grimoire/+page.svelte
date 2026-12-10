<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import Royaume, { type Filtre } from '#lib/components/Royaume.svelte';
  import AideMemoire from '#lib/components/AideMemoire.svelte';
  import Icone from '#lib/components/Icone.svelte';
  import Markdown from '#lib/components/Markdown.svelte';
  import { api, dateRelative } from '#lib/client/api.ts';
  import type { DomaineCarte, NoeudCarte, Notion } from '#lib/shared/types.ts';
  import { glisserPourFermer } from '#lib/client/gestes.ts';

  let { data } = $props();

  // ── quel royaume, quelle sélection ─────────────────────────────────────────
  const coursDe = (id: string | null) => (id ? data.carte.domaines.find((d) => d.noeuds.some((n) => n.id === id))?.cours : undefined);
  let cours = $state(page.url.searchParams.get('d') ?? coursDe(page.url.searchParams.get('n')) ?? data.carte.domaines[0]?.cours ?? '');
  let selection = $state<string | null>(page.url.searchParams.get('n'));
  let filtre = $state<Filtre>('tout');
  let vue = $state<'carte' | 'memo'>(page.url.searchParams.get('v') === 'memo' ? 'memo' : 'carte');
  let recherche = $state('');
  let royaume = $state<Royaume>();
  let feuille = $state<HTMLElement>();
  let legende = $state(false);
  let apercu = $state(false); // téléphone : l'aperçu du royaume est une feuille qu'on appelle
  let info = $state<{ x: number; y: number; titre: string; texte: string; genre: string } | null>(null);

  const domaine = $derived<DomaineCarte | undefined>(data.carte.domaines.find((d) => d.cours === cours) ?? data.carte.domaines[0]);
  const parId = $derived(new Map((domaine?.noeuds ?? []).map((n) => [n.id, n])));
  const sel = $derived(selection ? parId.get(selection) : undefined);

  onMount(() => {
    legende = localStorage.getItem('grimoire.legende') === 'ouverte';
  });
  function basculerLegende() {
    legende = !legende;
    localStorage.setItem('grimoire.legende', legende ? 'ouverte' : 'fermee');
  }

  // L'adresse suit la carte (sans recharger la page) : on peut la partager, ou y revenir.
  $effect(() => {
    const u = new URL(page.url.href);
    u.searchParams.set('d', cours);
    if (selection) u.searchParams.set('n', selection);
    else u.searchParams.delete('n');
    if (vue === 'memo') u.searchParams.set('v', 'memo');
    else u.searchParams.delete('v');
    if (u.search !== page.url.search) history.replaceState(history.state, '', u);
  });

  function choisirRoyaume(c: string) {
    if (c === cours) return;
    cours = c;
    selection = null;
    recherche = '';
    info = null;
  }

  // ── détail d'une notion (énoncé, pièges, séances…) ─────────────────────────
  type Detail = {
    notion: Notion;
    voisinage: { seances: { slug: string; date: string; sujet: string }[] };
    simulations: { slug: string; titre: string }[];
  };
  let detail = $state<Detail | null>(null);
  $effect(() => {
    const s = selection;
    detail = null;
    if (!s || parId.get(s)?.genre !== 'notion') return;
    api<Detail>(`/api/notion/${encodeURIComponent(s)}`)
      .then((d) => {
        if (selection === s) detail = d;
      })
      .catch(() => {});
  });

  // ── ce que la carte sait d'une notion ───────────────────────────────────────
  const raisonnementsDe = (slug: string) => (domaine?.raisonnements ?? []).filter((r) => r.conclusion === slug);
  const consequencesDe = (slug: string) => [...new Set((domaine?.raisonnements ?? []).filter((r) => r.premisses.includes(slug)).map((r) => r.conclusion))];
  const confusionsDe = (slug: string) => (domaine?.confusions ?? []).filter((c) => c.a === slug || c.b === slug).map((c) => ({ autre: c.a === slug ? c.b : c.a, note: c.note }));
  const aEtudier = (slug: string) => {
    // tous les prérequis (récursifs) pas encore solides, les plus fragiles d'abord
    const vu = new Set<string>();
    const pile = [slug];
    while (pile.length) {
      const x = pile.pop()!;
      for (const r of raisonnementsDe(x)) for (const p of r.premisses) if (!vu.has(p)) (vu.add(p), pile.push(p));
    }
    const ordre: Record<string, number> = { neuve: 0, fragile: 1, solide: 2, 'maîtrisée': 3 };
    return [...vu]
      .map((s) => parId.get(s)!)
      .filter(Boolean)
      .filter((n) => n.forge === 'fragile' || n.forge === 'neuve' || n.due)
      .sort((a, b) => (ordre[a.forge] ?? 0) - (ordre[b.forge] ?? 0));
  };
  const notionsDe = (id: string) => (domaine?.noeuds ?? []).filter((n) => n.genre === 'notion' && (n.parent === id || (parId.get(n.parent ?? '')?.parent ?? '') === id));

  const porteusesFragiles = $derived.by(() => {
    if (!domaine) return [];
    const poids = new Map<string, number>();
    for (const r of domaine.raisonnements) for (const p of r.premisses) poids.set(p, (poids.get(p) ?? 0) + 1);
    return domaine.noeuds
      .filter((n) => n.genre === 'notion' && (n.forge === 'fragile' || n.forge === 'neuve') && (poids.get(n.id) ?? 0) > 0)
      .sort((a, b) => (poids.get(b.id) ?? 0) - (poids.get(a.id) ?? 0))
      .map((n) => ({ ...n, poids: poids.get(n.id) ?? 0 }));
  });
  const dues = $derived((domaine?.noeuds ?? []).filter((n) => n.genre === 'notion' && n.due));

  const resultats = $derived.by(() => {
    const q = recherche.trim();
    if (!q || !domaine) return [];
    const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const mots = norm(q).split(/\s+/).filter(Boolean);
    return domaine.noeuds
      .filter((n) => {
        const t = norm(`${n.nom} ${n.titre} ${n.essence} ${n.id}`);
        return mots.every((m) => t.includes(m));
      })
      .sort((a, b) => Number(b.genre !== 'notion') - Number(a.genre !== 'notion'))
      .slice(0, 9);
  });
  function aller(id: string) {
    recherche = '';
    selection = id;
    if (vue === 'memo') vue = 'carte';
    setTimeout(() => royaume?.viser(id), 60);
  }

  const etats = ['solide', 'maîtrisée', 'fragile', 'neuve'] as const;
  const varEtat = (e: string) => (e === 'maîtrisée' ? 'maitrisee' : e);
  const filtres: { id: Filtre; libelle: string; aide: string }[] = [
    { id: 'tout', libelle: 'Tout', aide: 'Toutes les notions' },
    { id: 'dues', libelle: 'À forger', aide: 'Les notions dont la forge est due' },
    { id: 'porteuses', libelle: 'Fragiles et porteuses', aide: "Pas encore acquises, et d'autres reposent dessus : à consolider d'abord" },
    { id: 'pieges', libelle: 'Pièges vus', aide: 'Les notions où tu es déjà tombé' }
  ];

  const forger = (n: NoeudCarte) => `/salle?nouvelle=1&dire=${encodeURIComponent(`Forge la notion « ${n.nom} » ([[${n.id}]]).`)}`;
  const revoir = (n: NoeudCarte) => `/salle?nouvelle=1&dire=${encodeURIComponent(`Je veux revoir « ${n.nom} » ([[${n.id}]]) : pars de ce que je sais déjà.`)}`;
  const forgerTheme = (t: NoeudCarte) => `/salle?nouvelle=1&dire=${encodeURIComponent(`Forge le thème « ${t.titre} » : ${notionsDe(t.id).map((n) => `[[${n.id}]]`).join(', ')}.`)}`;
  const formuleMd = (f: string) => (f.includes('$') ? f : `$${f}$`);
</script>

<svelte:head><title>Grimoire · Carte du royaume</title></svelte:head>

{#if !domaine}
  <div class="vide">Le grimoire est vide. Après la première leçon, Merlin y dessinera les royaumes.</div>
{:else}
  <div class="page-carte">
    <header class="royaumes" aria-label="Royaumes">
      {#each data.carte.domaines as d (d.cours)}
        <button class="royaume" class:actif={d.cours === cours} class:inconnu={!d.total} style="--teinte: {d.couleur || 'var(--accent)'}" onclick={() => choisirRoyaume(d.cours)} aria-pressed={d.cours === cours}>
          <span class="blason" aria-hidden="true">{d.embleme || '✦'}</span>
          <span class="noms">
            <span class="code">{d.cours}</span>
            <span class="nom-royaume">{d.royaume || d.titre}</span>
          </span>
          {#if d.total}
            <span class="barre" title="{d.total} notions" aria-hidden="true">
              {#each etats as e}{#if d.parEtat[e]}<i style="flex: {d.parEtat[e]}; background: var(--f-{varEtat(e)})"></i>{/if}{/each}
            </span>
            {#if d.dues}<span class="pastille" title="{d.dues} à forger">{d.dues}</span>{/if}
          {:else}
            <span class="terre">terre inconnue</span>
          {/if}
        </button>
      {/each}
    </header>

    <div class="outils">
      <div class="cherche">
        <input class="champ" type="search" placeholder="Chercher dans {domaine.cours}…" bind:value={recherche} aria-label="Chercher une notion ou un thème" enterkeyhint="search" onkeydown={(e) => e.key === 'Enter' && resultats[0] && aller(resultats[0].id)} />
        {#if resultats.length}
          <ul class="carte resultats">
            {#each resultats as r}
              <li>
                <button onclick={() => aller(r.id)}>
                  <span class="mini">{r.genre === 'notion' ? '·' : r.embleme || '◈'}</span>
                  <span class="r-titre">{r.genre === 'notion' ? r.nom : r.titre}</span>
                  <span class="muet petit-texte">{r.genre === 'region' ? 'région' : r.genre === 'theme' ? 'thème' : (parId.get(r.parent ?? '')?.titre ?? '')}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
      {#if vue === 'carte'}
        <div class="puces" role="group" aria-label="Mettre en lumière">
          {#each filtres as f}
            <button class="puce" class:on={filtre === f.id} onclick={() => (filtre = f.id)} title={f.aide}>{f.libelle}</button>
          {/each}
        </div>
      {/if}
      <span class="espace"></span>
      <div class="bascule" role="group" aria-label="Vue">
        <button class:on={vue === 'carte'} onclick={() => (vue = 'carte')} aria-label="Carte"><Icone nom="graphe" taille={15} /><span class="t">Carte</span></button>
        <button class:on={vue === 'memo'} onclick={() => (vue = 'memo')} aria-label="Aide-mémoire"><Icone nom="liste" taille={15} /><span class="t">Aide-mémoire</span></button>
      </div>
      {#if vue === 'carte'}
        <button class="bouton petit discret" onclick={() => royaume?.centrer()} title="Tout voir" aria-label="Recentrer la carte"><Icone nom="agrandir" taille={16} /></button>
      {/if}
    </div>

    <div class="corps">
      {#if !domaine.total}
        <div class="terre-inconnue">
          <div class="grand" style="color: {domaine.couleur || 'var(--accent)'}">{domaine.embleme || '✦'}</div>
          <h2>{domaine.royaume || domaine.titre}</h2>
          <p class="muet">{domaine.legende}</p>
          <p>Cette terre n'est pas encore explorée : la carte se dessinera au fil des leçons, notion après notion.</p>
          <a class="bouton principal" href="/salle?nouvelle=1&dire={encodeURIComponent(`Commençons ${domaine.cours} : ${domaine.titre}.`)}"><Icone nom="salle" taille={15} /> Partir en exploration</a>
        </div>
      {:else if vue === 'memo'}
        <AideMemoire {domaine} {selection} surChoix={aller} />
      {:else}
        <div class="toile">
          <Royaume bind:this={royaume} {domaine} bind:selection {filtre} surOuvrir={(id) => goto(`/grimoire/n/${id}`)} surInfo={(i) => (info = i)} />
          {#if info}
            <div class="bulle {info.genre}" style="left: {info.x + 16}px; top: {info.y + 18}px">
              {#if info.titre}<strong>{info.titre}</strong>{/if}
              <span>{info.texte}</span>
            </div>
          {/if}
          {#if !legende}<div class="rappel"><b>→</b> mène à · fondations en haut</div>{/if}
          {#if !sel}<button class="ouvrir-apercu" onclick={() => (apercu = !apercu)} aria-expanded={apercu}>{apercu ? 'Fermer' : 'Où j’en suis'}</button>{/if}
          <button class="ouvrir-legende" onclick={basculerLegende} aria-expanded={legende} aria-label="Légende">{legende ? '×' : '?'}</button>
          {#if legende && !sel}
            <div class="legende">
              <p class="titre-leg">Lire la carte</p>
              <ul>
                <li><i class="ico fl">→</i> <span><b>« mène à »</b> : <i>A → B</i> veut dire que A sert à comprendre B. Les fondations sont en haut.</span></li>
                <li><i class="ico medaille">◉</i> <span><b>Médaillon</b> : un thème ou une région. Clique ou zoome pour l'ouvrir ; l'anneau montre où tu en es.</span></li>
                <li><i class="ico due"></i> <span>Anneau pointillé : à forger · <i class="ico flag">2</i> pièges vus · <i class="ico or"></i> fragile et porteuse</span></li>
              </ul>
              <p class="muet petit-texte">Survole une notion : ce qui la précède s'allume en or, ce qu'elle permet en rouge. Les confusions sont dans le panneau.</p>
            </div>
          {/if}
        </div>
      {/if}

      {#if vue === 'carte' && domaine.total}
        <aside class="panneau carte" class:apercu={!sel} class:ouvert={!!sel || apercu} bind:this={feuille}>
          <span class="poignee" aria-hidden="true" use:glisserPourFermer={{ sens: 'bas', fermer: () => (selection = null), feuille: () => feuille }}></span>

          {#if sel && sel.genre === 'notion'}
            {@const n = sel}
            {@const theme = parId.get(n.parent ?? '')}
            <div class="ligne">
              <span class="etiquette forge forge-{n.forge}">{n.forge}</span>
              {#if n.type === 'fondation'}<span class="etiquette" title="Posée sans démonstration">fondation</span>{/if}
              {#if n.due}<span class="etiquette due">à forger</span>{/if}
              <span class="espace"></span>
              <button class="bouton petit discret" onclick={() => (selection = null)} aria-label="Fermer"><Icone nom="fermer" taille={16} /></button>
            </div>
            {#if theme}
              <p class="fil muet petit-texte">
                {#if theme.parent && parId.get(theme.parent)}<button class="lien" onclick={() => aller(theme.parent!)}>{parId.get(theme.parent)!.titre}</button> ›{/if}
                <button class="lien" onclick={() => aller(theme.id)}>{theme.titre}</button>
              </p>
            {/if}
            <h2>{n.titre}</h2>

            {#if detail?.notion.explication}<Markdown source={detail.notion.explication} />{/if}

            {#if detail?.notion.pieges.length}
              <section class="pieges-bloc">
                <h3>⚑ Pièges vus : là où tu es déjà tombé</h3>
                <ul>
                  {#each [...detail.notion.pieges].reverse() as p}
                    <li><span class="muet petit-texte">{p.date}{p.contexte ? ' · ' + p.contexte : ''}</span> <Markdown source={p.texte} /></li>
                  {/each}
                </ul>
              </section>
            {/if}

            {#if confusionsDe(n.id).length}
              <section>
                <h3>≠ Ne pas confondre avec</h3>
                {#each confusionsDe(n.id) as c}
                  {@const o = parId.get(c.autre)}
                  <button class="lien-notion confusion" onclick={() => aller(c.autre)}>
                    <strong>{o?.nom ?? c.autre}</strong>
                    <span class="note">{c.note}</span>
                  </button>
                {/each}
              </section>
            {/if}

            {#if raisonnementsDe(n.id).length}
              <section>
                <h3>Vient de (ce qui y mène)</h3>
                {#each raisonnementsDe(n.id) as r}
                  <div class="groupe">
                    {#each r.premisses as p, i}
                      {#if i > 0}<span class="plus">+</span>{/if}
                      {@const o = parId.get(p)}
                      <button class="lien-notion" onclick={() => aller(p)}><span class="point forge-{o?.forge}"></span>{o?.nom ?? p}</button>
                    {/each}
                  </div>
                {/each}
                {#if aEtudier(n.id).length}
                  <div class="amont">
                    <strong>À consolider d'abord</strong>
                    <p class="muet petit-texte">Si cette notion ne tient pas, regarde ici :</p>
                    {#each aEtudier(n.id) as a}
                      <button class="lien-notion" onclick={() => aller(a.id)}><span class="point forge-{a.forge}"></span>{a.nom}</button>
                    {/each}
                  </div>
                {/if}
              </section>
            {/if}

            {#if consequencesDe(n.id).length}
              <section>
                <h3>Mène à</h3>
                {#each consequencesDe(n.id) as c}
                  {@const o = parId.get(c)}
                  <button class="lien-notion" onclick={() => aller(c)}><span class="point forge-{o?.forge}"></span>{o?.nom ?? c}</button>
                {/each}
              </section>
            {/if}

            <p class="muet petit-texte quand">
              {#if n.prochaine}Prochaine forge {dateRelative(n.prochaine)} ({n.prochaine}){/if}
              {#if detail?.notion.derniereForge} · dernière {dateRelative(detail.notion.derniereForge)}{/if}
            </p>
            {#if detail?.simulations.length}
              <section>
                <h3>Simulations</h3>
                {#each detail.simulations as s}<a class="lien-notion" href="/simulations/{s.slug}"><Icone nom="simulation" taille={14} /> {s.titre}</a>{/each}
              </section>
            {/if}
            <div class="actions">
              <a class="bouton petit" href="/grimoire/n/{n.id}"><Icone nom="oeil" taille={15} /> Fiche</a>
              <a class="bouton petit" href={forger(n)}><Icone nom="forge" taille={15} /> Forger</a>
              <a class="bouton petit" href={revoir(n)}><Icone nom="salle" taille={15} /> Revoir</a>
            </div>
          {:else if sel}
            {@const g = sel}
            {@const liste = notionsDe(g.id)}
            <div class="ligne">
              <span class="etiquette">{g.genre === 'region' ? 'région' : 'thème'}</span>
              <span class="espace"></span>
              <button class="bouton petit discret" onclick={() => (selection = null)} aria-label="Fermer"><Icone nom="fermer" taille={16} /></button>
            </div>
            <h2><span class="emb">{g.embleme}</span> {g.titre}</h2>
            {#if g.legende}<p class="legende-g">{g.legende}</p>{/if}
            {#if g.essence}<p>{g.essence}</p>{/if}
            {#if g.formule}<div class="formule"><Markdown source={formuleMd(g.formule)} /></div>{/if}
            <section>
              <h3>{liste.length} notion{liste.length > 1 ? 's' : ''}{g.genre === 'theme' ? ', des fondations aux conséquences' : ''}</h3>
              {#if g.genre === 'region'}
                {#each g.enfants as tid}
                  {@const t = parId.get(tid)}
                  {#if t}<button class="lien-notion theme" onclick={() => aller(tid)}><span class="emb">{t.embleme}</span> <strong>{t.titre}</strong> <span class="muet petit-texte poids">{t.enfants.length}</span></button>{/if}
                {/each}
              {:else}
                {#each liste as n}
                  <button class="lien-notion" onclick={() => aller(n.id)}>
                    <span class="point forge-{n.forge}"></span>{n.nom}
                    {#if n.pieges}<span class="mini-flag">{n.pieges}</span>{/if}
                    {#if n.due}<span class="mini-due" title="à forger"></span>{/if}
                  </button>
                {/each}
              {/if}
            </section>
            {#if g.genre === 'theme'}
              <div class="actions"><a class="bouton petit" href={forgerTheme(g)}><Icone nom="forge" taille={15} /> Forger ce thème</a></div>
            {/if}
          {:else}
            <p class="sur-titre muet petit-texte">{domaine.cours}</p>
            <h2><span class="emb" style="color: {domaine.couleur}">{domaine.embleme}</span> {domaine.royaume || domaine.titre}</h2>
            <p class="legende-g">{domaine.legende}</p>
            <p class="muet petit-texte">{domaine.titre} · {domaine.total} notions</p>
            <div class="barre grande" aria-hidden="true">
              {#each etats as e}{#if domaine.parEtat[e]}<i style="flex: {domaine.parEtat[e]}; background: var(--f-{varEtat(e)})" title="{e} : {domaine.parEtat[e]}"></i>{/if}{/each}
            </div>
            <p class="petit-texte etats">
              {#each etats as e}{#if domaine.parEtat[e]}<span><i class="point forge-{e}"></i>{domaine.parEtat[e]} {e}</span>{/if}{/each}
            </p>

            {#if dues.length}
              <section>
                <h3>À forger maintenant</h3>
                {#each dues.slice(0, 6) as n}<button class="lien-notion" onclick={() => aller(n.id)}><span class="point forge-{n.forge}"></span>{n.nom}</button>{/each}
                {#if dues.length > 6}<p class="muet petit-texte">… et {dues.length - 6} autres (filtre « À forger »).</p>{/if}
              </section>
            {/if}
            {#if porteusesFragiles.length}
              <section>
                <h3>Fragiles, et d'autres reposent dessus</h3>
                <p class="muet petit-texte">Consolide-les en premier : tout ce qu'elles portent en dépend.</p>
                {#each porteusesFragiles.slice(0, 6) as n}
                  <button class="lien-notion" onclick={() => aller(n.id)}><span class="point forge-{n.forge}"></span>{n.nom}<span class="muet petit-texte poids">porte {n.poids}</span></button>
                {/each}
              </section>
            {/if}
            {#if domaine.aRanger.length}
              <p class="muet petit-texte">{domaine.aRanger.length} notion{domaine.aRanger.length > 1 ? 's' : ''} pas encore rangée{domaine.aRanger.length > 1 ? 's' : ''} dans un thème (Merlin s'en occupe).</p>
            {/if}
            <p class="astuce muet petit-texte">Zoome sur un médaillon pour voir ce qu'il contient, ou clique-le. Chaque flèche se lit « mène à ».</p>
          {/if}
        </aside>
      {/if}
    </div>
  </div>
{/if}

<style>
  .page-carte {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .vide {
    padding: 3rem;
    text-align: center;
    color: var(--encre-3);
  }
  /* ── royaumes ── */
  .royaumes {
    display: flex;
    gap: 0.5rem;
    padding: 0.6rem 1.2rem 0.2rem;
    overflow-x: auto;
    scrollbar-width: none;
    flex-shrink: 0;
  }
  .royaumes::-webkit-scrollbar {
    display: none;
  }
  .royaume {
    --teinte: var(--accent);
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.4rem 0.8rem 0.4rem 0.5rem;
    border: 1px solid var(--bord);
    border-radius: 999px;
    background: var(--surface);
    color: var(--encre);
    cursor: pointer;
    flex-shrink: 0;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .royaume:hover {
    border-color: var(--teinte);
  }
  .royaume.actif {
    border-color: var(--teinte);
    box-shadow: 0 0 0 1px var(--teinte), var(--ombre);
    background: color-mix(in srgb, var(--teinte) 9%, var(--surface));
  }
  .royaume.inconnu {
    opacity: 0.62;
    border-style: dashed;
  }
  .blason {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    border: 2px solid var(--teinte);
    color: var(--teinte);
    font-family: var(--police-titre);
    font-size: 1.1rem;
    background: var(--surface);
  }
  .noms {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
    text-align: left;
  }
  .code {
    font-size: 0.7rem;
    letter-spacing: 0.08em;
    color: var(--encre-3);
    font-weight: 600;
  }
  .nom-royaume {
    font-family: var(--police-titre);
    font-size: 1rem;
  }
  .barre {
    display: flex;
    width: 46px;
    height: 6px;
    border-radius: 3px;
    overflow: hidden;
    gap: 1px;
  }
  .barre.grande {
    width: 100%;
    height: 9px;
    margin: 0.5rem 0 0.35rem;
    border-radius: 5px;
  }
  .barre i {
    display: block;
    min-width: 3px;
  }
  .pastille {
    background: var(--accent);
    color: var(--fond);
    font-size: 0.72rem;
    font-weight: 700;
    border-radius: 999px;
    padding: 0.05em 0.5em;
    min-width: 1.4em;
    text-align: center;
  }
  .terre {
    font-size: 0.75rem;
    font-style: italic;
    color: var(--encre-3);
  }
  /* ── outils ── */
  .outils {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    padding: 0.5rem 1.2rem 0.6rem;
    border-bottom: 1px solid var(--bord);
    flex-wrap: wrap;
    flex-shrink: 0;
  }
  .cherche {
    position: relative;
    width: 250px;
  }
  .cherche .champ {
    padding: 0.35em 0.6em;
    font-size: 0.9rem;
  }
  .resultats {
    position: absolute;
    z-index: 8;
    top: 100%;
    left: 0;
    right: 0;
    list-style: none;
    margin: 4px 0 0;
    padding: 0.25rem;
    box-shadow: var(--ombre-forte);
    min-width: 280px;
  }
  .resultats button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    text-align: left;
    padding: 0.4rem 0.5rem;
    border: none;
    background: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 0.9rem;
    color: var(--encre);
  }
  .resultats button:hover {
    background: var(--accent-doux);
  }
  .r-titre {
    flex: 1;
  }
  .mini {
    width: 1.1rem;
    text-align: center;
    color: var(--accent);
    font-family: var(--police-titre);
  }
  .puces {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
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
  .bascule {
    display: inline-flex;
    border: 1px solid var(--bord);
    border-radius: 8px;
    overflow: hidden;
  }
  .bascule button {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.7rem;
    border: none;
    background: var(--surface);
    color: var(--encre-2);
    cursor: pointer;
    font-size: 0.86rem;
  }
  .bascule button.on {
    background: var(--accent-doux);
    color: var(--accent-encre);
    font-weight: 600;
  }
  /* ── corps ── */
  .corps {
    flex: 1;
    display: flex;
    min-height: 0;
    position: relative;
  }
  .toile {
    flex: 1;
    position: relative;
    min-width: 0;
    background:
      radial-gradient(ellipse at 50% 42%, color-mix(in srgb, var(--surface) 70%, transparent), transparent 70%),
      radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--bord-fort) 38%, transparent) 1px, transparent 1.3px) 0 0 / 26px 26px;
  }
  .terre-inconnue {
    flex: 1;
    display: grid;
    place-content: center;
    justify-items: center;
    text-align: center;
    gap: 0.4rem;
    padding: 2rem;
  }
  .terre-inconnue .grand {
    font-family: var(--police-titre);
    font-size: 4rem;
    line-height: 1;
    opacity: 0.55;
  }
  .bulle {
    position: absolute;
    z-index: 6;
    max-width: 330px;
    pointer-events: none;
    padding: 0.45rem 0.65rem;
    border-radius: 8px;
    background: var(--surface);
    border: 1px solid var(--bord-fort);
    box-shadow: var(--ombre-forte);
    font-size: 0.88rem;
    line-height: 1.35;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }
  .bulle strong {
    font-size: 0.74rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--encre-3);
  }
  .rappel {
    position: absolute;
    left: 0.8rem;
    bottom: 0.8rem;
    z-index: 3;
    padding: 0.25rem 0.7rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--surface) 90%, transparent);
    border: 1px solid var(--bord);
    font-size: 0.82rem;
    color: var(--encre-2);
    pointer-events: none;
  }
  .rappel b {
    color: var(--accent);
    margin-right: 0.2em;
  }
  .ouvrir-apercu {
    display: none;
    position: absolute;
    left: 0.8rem;
    bottom: 0.8rem;
    z-index: 5;
    padding: 0.4rem 0.9rem;
    border-radius: 999px;
    border: 1px solid var(--bord-fort);
    background: var(--surface);
    color: var(--encre);
    font-size: 0.88rem;
    box-shadow: var(--ombre);
    cursor: pointer;
  }
  .ouvrir-legende {
    position: absolute;
    right: 0.8rem;
    bottom: 0.8rem;
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 50%;
    border: 1px solid var(--bord-fort);
    background: var(--surface);
    color: var(--encre-2);
    font-family: var(--police-titre);
    font-size: 1.1rem;
    box-shadow: var(--ombre);
    cursor: pointer;
    z-index: 5;
  }
  .legende {
    position: absolute;
    left: 0.8rem;
    bottom: 0.8rem;
    z-index: 4;
    max-width: 360px;
    padding: 0.7rem 0.85rem;
    border-radius: var(--r);
    background: color-mix(in srgb, var(--surface) 94%, transparent);
    border: 1px solid var(--bord);
    box-shadow: var(--ombre);
    font-size: 0.84rem;
    backdrop-filter: blur(4px);
  }
  .legende ul {
    list-style: none;
    margin: 0.3rem 0;
    padding: 0;
    display: grid;
    gap: 0.28rem;
  }
  .legende li {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
    line-height: 1.3;
  }
  .legende p {
    margin: 0;
  }
  .titre-leg {
    font-family: var(--police-titre);
    font-size: 1rem;
  }
  .ico {
    flex: 0 0 1.9rem;
    text-align: center;
    font-style: normal;
    font-weight: 700;
    color: var(--encre-2);
    display: inline-block;
  }
  .ico.fl {
    color: var(--encre);
    font-size: 1.1rem;
  }
  .ico.medaille {
    color: var(--accent);
  }
  .ico.due {
    flex: 0 0 auto;
    width: 12px;
    height: 12px;
    border: 2px dashed var(--accent);
    border-radius: 6px;
    vertical-align: -2px;
  }
  .ico.flag {
    flex: 0 0 auto;
    width: 15px;
    height: 15px;
    line-height: 15px;
    font-size: 0.65rem;
    color: #fff;
    background: var(--f-fragile);
    border-radius: 50%;
    vertical-align: -2px;
  }
  .ico.or {
    flex: 0 0 auto;
    width: 9px;
    height: 9px;
    background: var(--or);
    border-radius: 50%;
  }
  /* ── panneau ── */
  .panneau {
    width: 390px;
    flex-shrink: 0;
    margin: 0.8rem;
    padding: 1rem 1.1rem;
    overflow-y: auto;
    border-radius: var(--r);
  }
  .poignee {
    display: none;
  }
  .panneau h2 {
    margin: 0.6rem 0 0.4rem;
    font-size: 1.18rem;
    line-height: 1.25;
  }
  .panneau h3 {
    font-size: 0.76rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--encre-3);
    font-family: var(--police);
    margin: 1.1rem 0 0.4rem;
  }
  .emb {
    font-family: var(--police-titre);
    color: var(--accent);
    margin-right: 0.15em;
  }
  .legende-g {
    font-style: italic;
    color: var(--encre-2);
    margin: 0.1rem 0 0.6rem;
  }
  .sur-titre {
    margin: 0.2rem 0 0;
    letter-spacing: 0.08em;
  }
  .fil {
    margin: 0.5rem 0 0;
  }
  .lien {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent-encre);
    cursor: pointer;
    font: inherit;
    text-decoration: underline dotted;
  }
  .etiquette.due {
    border-color: var(--accent);
    color: var(--accent-encre);
  }
  .formule {
    padding: 0.25rem 0.6rem;
    background: var(--surface-2);
    border-radius: var(--r-petit);
    border-left: 3px solid var(--or);
    overflow-x: auto;
  }
  .lien-notion {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    width: 100%;
    text-align: left;
    padding: 0.38rem 0.55rem;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    background: var(--surface-2);
    cursor: pointer;
    margin-bottom: 0.3rem;
    font-size: 0.9rem;
    color: var(--encre);
    text-decoration: none;
  }
  .lien-notion:hover {
    border-color: var(--accent);
  }
  .lien-notion.theme {
    font-size: 0.95rem;
  }
  .lien-notion.confusion {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.1rem;
    border-color: color-mix(in srgb, var(--f-fragile) 55%, var(--bord));
    border-style: dashed;
    background: var(--f-fragile-doux);
  }
  .note {
    font-size: 0.84rem;
    color: var(--encre-2);
  }
  .point {
    width: 0.62em;
    height: 0.62em;
    border-radius: 50%;
    flex-shrink: 0;
    display: inline-block;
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
  .poids {
    margin-left: auto;
  }
  .mini-flag {
    margin-left: auto;
    background: var(--f-fragile);
    color: #fff;
    font-size: 0.7rem;
    font-weight: 700;
    border-radius: 999px;
    min-width: 1.3em;
    text-align: center;
    padding: 0 0.3em;
  }
  .mini-due {
    width: 0.7em;
    height: 0.7em;
    border: 2px dashed var(--accent);
    border-radius: 50%;
  }
  .groupe {
    display: flex;
    flex-direction: column;
    padding: 0.3rem;
    border-left: 2px solid var(--or);
    margin-bottom: 0.4rem;
  }
  .groupe .lien-notion {
    margin-bottom: 0.15rem;
  }
  .plus {
    font-weight: 700;
    color: var(--encre-3);
    text-align: center;
    margin: -0.1rem 0 0.1rem;
    font-size: 0.8rem;
  }
  .amont {
    margin-top: 0.7rem;
    padding: 0.6rem 0.7rem;
    background: var(--f-fragile-doux);
    border-radius: var(--r-petit);
  }
  .amont p {
    margin: 0.15rem 0 0.4rem;
  }
  .pieges-bloc {
    margin-top: 0.8rem;
    padding: 0.2rem 0.75rem 0.5rem;
    border-radius: var(--r-petit);
    border: 1px solid color-mix(in srgb, var(--f-fragile) 45%, var(--bord));
    background: var(--f-fragile-doux);
  }
  .pieges-bloc h3 {
    color: var(--f-fragile);
  }
  .pieges-bloc ul {
    margin: 0;
    padding-left: 1rem;
    font-size: 0.9rem;
  }
  .pieges-bloc li :global(p) {
    margin: 0.1rem 0 0.4rem;
  }
  .etats {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 0.9rem;
  }
  .etats span {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  .quand {
    margin-top: 1rem;
  }
  .astuce {
    margin-top: 1.2rem;
  }
  .actions {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
    margin-top: 1rem;
  }
  @media (max-width: 860px) {
    .royaumes {
      padding: 0.5rem 0.75rem 0.2rem;
    }
    .nom-royaume {
      font-size: 0.92rem;
    }
    .barre:not(.grande) {
      display: none;
    }
    .outils {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 0.5rem;
      padding: 0.4rem 0.75rem 0.5rem;
    }
    .espace {
      display: none;
    }
    .bascule .t {
      display: none;
    }
    .bascule button {
      padding: 0.4rem 0.65rem;
    }
    .panneau:not(.ouvert) {
      display: none;
    }
    .ouvrir-apercu {
      display: block;
    }
    .rappel {
      bottom: 3.4rem;
    }
    .cherche {
      width: 100%;
    }
    .puces {
      grid-column: 1 / -1;
      grid-row: 2;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .puce {
      flex-shrink: 0;
      white-space: nowrap;
    }
    .legende {
      right: 0.8rem;
      bottom: 3.4rem;
      left: 0.8rem;
      max-width: none;
    }
    .panneau {
      position: absolute;
      inset: auto 0 0 0;
      width: auto;
      max-height: 50%;
      margin: 0;
      padding-top: 0;
      z-index: 6;
      border-radius: 18px 18px 0 0;
      border-bottom: none;
      box-shadow: var(--ombre-forte);
      overscroll-behavior: contain;
      animation: monte 0.22s ease-out;
    }
    .poignee {
      display: block;
      position: sticky;
      top: 0;
      z-index: 1;
      margin: 0 -1.1rem 0.2rem;
      width: calc(100% + 2.2rem);
      background: var(--surface);
    }
  }
</style>
