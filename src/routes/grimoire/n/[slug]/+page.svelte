<script lang="ts">
  import FichierEditable from '#lib/components/FichierEditable.svelte';
  import Markdown from '#lib/components/Markdown.svelte';
  import Icone from '#lib/components/Icone.svelte';
  import { dateLongue, dateRelative } from '#lib/client/api.ts';

  let { data } = $props();
  const existants = $derived(new Set(Object.keys(data.existants)));
  const titres = $derived(data.existants);
  const sansFrontmatter = (s: string) => s.replace(/^---\n[\s\S]*?\n---\n?/, '');
  const etats = ['neuve', 'fragile', 'solide', 'maîtrisée'];
</script>

<svelte:head><title>{data.fantome ? data.slug : data.notion.titre} · Grimoire</title></svelte:head>

{#if data.fantome}
  <div class="page etroite">
    <p class="muet"><a href="/grimoire">Grimoire</a> / notion fantôme</p>
    <h1 class="mono">{data.slug}</h1>
    <p>Cette notion est citée dans le grimoire, mais n'a pas encore sa note. Elle n'a peut-être jamais été enseignée, et le grimoire ne consigne que ce qui l'a été.</p>
    {#if data.mentions.length}
      <p class="muet">Citée par :</p>
      <ul>{#each data.mentions as m}<li><a href="/grimoire/n/{m.slug}">{m.titre}</a></li>{/each}</ul>
    {/if}
    <a class="bouton principal" href="/salle?nouvelle=1&dire={encodeURIComponent(`Apprends-moi la notion [[${data.slug}]] : elle est citée dans mon grimoire mais n'a pas de note.`)}"><Icone nom="salle" /> Demander à Merlin de l'enseigner</a>
  </div>
{:else}
  {@const n = data.notion}
  <div class="page">
    <p class="muet fil"><a href="/grimoire">Grimoire</a> / <a href="/grimoire/notions?cours={encodeURIComponent(n.cours)}">{n.cours || 'Sans cours'}</a> / {n.slug}</p>
    <div class="colonnes">
      <article class="carte principal">
        <div class="ligne etiquettes">
          <span class="etiquette forge forge-{n.forge}">{n.forge}</span>
          {#if n.type === 'fondation'}<span class="etiquette" title="Posée sans démonstration">fondation</span>{/if}
          {#if n.lignes > 15}<span class="etiquette" title="Une notion qui dépasse 15 lignes en contient probablement deux">{n.lignes} lignes : à scinder ?</span>{/if}
        </div>
        <FichierEditable f={n.chemin} {existants} {titres}>
          {#snippet lecture(contenu)}
            <Markdown source={sansFrontmatter(contenu)} {existants} {titres} classe="notion-corps" />
          {/snippet}
        </FichierEditable>
      </article>

      <aside class="cote">
        <section class="carte bloc">
          <h3>Forge</h3>
          <div class="echelle">
            {#each etats as e}<span class="forge-{e}" class:atteint={etats.indexOf(e) <= etats.indexOf(n.forge)} title={e}></span>{/each}
          </div>
          <dl>
            <dt>Prochaine</dt>
            <dd class:due={n.prochaineForge && n.prochaineForge <= data.aujourdhui}>{n.prochaineForge ? `${dateLongue(n.prochaineForge)} (${dateRelative(n.prochaineForge)})` : 'jamais : date manquante'}</dd>
            <dt>Dernière</dt>
            <dd>{n.derniereForge ? dateLongue(n.derniereForge) : 'pas encore forgée'}</dd>
          </dl>
          <details>
            <summary class="petit-texte muet">Et après la prochaine épreuve ?</summary>
            <ul class="scenarios petit-texte">
              <li><strong>Réussie seul, sûr de toi</strong> → {data.scenarios.reussie.forge}, revue le {dateLongue(data.scenarios.reussie.prochaine)}</li>
              <li><strong>Avec un indice</strong> → {data.scenarios.aidee.forge}, le {dateLongue(data.scenarios.aidee.prochaine)}</li>
              <li><strong>Ratée</strong> → fragile, dès demain</li>
            </ul>
          </details>
          <a class="bouton principal plein" href="/salle?nouvelle=1&dire={encodeURIComponent(`Forge la notion « ${n.titre} » ([[${n.slug}]]).`)}"><Icone nom="forge" /> Forger maintenant</a>
        </section>

        {#if data.lignee.ancetres.length || data.lignee.descendants.length}
          <section class="carte bloc">
            <h3>Lignée</h3>
            {#if data.lignee.ancetres.length}
              <p class="muet petit-texte">Repose sur ({data.lignee.ancetres.length})</p>
              {#each data.lignee.ancetres as a}
                <a class="mini" class:fantome={a.genre === 'fantome'} href="/grimoire/n/{a.id}"><i class="forge-{a.forge}"></i>{a.titre}</a>
              {/each}
            {/if}
            {#if data.lignee.descendants.length}
              <p class="muet petit-texte">Débloque ({data.lignee.descendants.length})</p>
              {#each data.lignee.descendants as a}
                <a class="mini" class:fantome={a.genre === 'fantome'} href="/grimoire/n/{a.id}"><i class="forge-{a.forge}"></i>{a.titre}</a>
              {/each}
            {/if}
            <a class="petit-texte" href="/grimoire?n={n.slug}">Voir dans le graphe →</a>
          </section>
        {/if}

        {#if data.voisinage.retro.length}
          <section class="carte bloc">
            <h3>Citée par</h3>
            {#each data.voisinage.retro as r}<a class="mini" href="/grimoire/n/{r.slug}"><i class="forge-{r.forge}"></i>{r.titre}</a>{/each}
          </section>
        {/if}

        {#if data.voisinage.seances.length || data.simulations.length}
          <section class="carte bloc">
            <h3>Traces</h3>
            {#each data.voisinage.seances as s}<a class="mini" href="/grimoire/s/{s.slug}"><Icone nom="histoire" taille={14} />{s.date} · {s.sujet}</a>{/each}
            {#each data.simulations as s}<a class="mini" href="/simulations/{s.slug}"><Icone nom="simulation" taille={14} />{s.titre}</a>{/each}
          </section>
        {/if}
      </aside>
    </div>
  </div>
{/if}

<style>
  .page {
    max-width: 1180px;
    margin: 0 auto;
    padding: 1.2rem 1.4rem 3rem;
    width: 100%;
  }
  .etroite {
    max-width: 720px;
  }
  .fil {
    margin: 0 0 0.8rem;
    font-size: 0.88rem;
  }
  .fil a {
    color: inherit;
  }
  .colonnes {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    gap: 1rem;
    align-items: start;
  }
  .principal {
    padding: 1.2rem 1.4rem;
  }
  .etiquettes {
    margin-bottom: 0.6rem;
    flex-wrap: wrap;
  }
  .principal :global(.notion-corps h1) {
    font-size: 1.75rem;
    margin-top: 0;
  }
  .principal :global(.notion-corps h2) {
    font-family: var(--police);
    font-size: 0.76rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: var(--encre-3);
    margin-top: 1.6em;
  }
  .cote {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    position: sticky;
    top: 1rem;
  }
  .bloc {
    padding: 0.9rem 1rem;
  }
  .bloc h3 {
    font-family: var(--police);
    font-size: 0.74rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: var(--encre-3);
  }
  .echelle {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    margin-bottom: 0.7rem;
  }
  .echelle span {
    height: 8px;
    border-radius: 4px;
    background: var(--fond-2);
  }
  .echelle span.atteint {
    background: var(--c);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.2rem 0.8rem;
    margin: 0 0 0.6rem;
    font-size: 0.9rem;
  }
  dt {
    color: var(--encre-3);
  }
  dd {
    margin: 0;
  }
  dd.due {
    color: var(--f-fragile);
    font-weight: 600;
  }
  .scenarios {
    padding-left: 1rem;
    margin: 0.4rem 0 0.6rem;
  }
  .plein {
    width: 100%;
    justify-content: center;
    margin-top: 0.4rem;
  }
  .mini {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    padding: 0.3rem 0.4rem;
    margin: 0 -0.4rem;
    border-radius: 5px;
    color: var(--encre);
    text-decoration: none;
    font-size: 0.88rem;
  }
  .mini:hover {
    background: var(--surface-2);
  }
  .mini i {
    margin-top: 0.45em;
    width: 8px;
    height: 8px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--c, var(--f-fantome));
  }
  .mini.fantome {
    color: var(--encre-3);
  }
  @media (max-width: 960px) {
    .colonnes {
      grid-template-columns: minmax(0, 1fr);
    }
    .cote {
      position: static;
    }
    .page {
      padding: 0.8rem 0.75rem 2rem;
    }
    .principal {
      padding: 1rem 1rem 1.2rem;
    }
    .fil {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
</style>
