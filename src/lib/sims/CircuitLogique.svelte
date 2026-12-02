<script lang="ts">
  import { untrack } from 'svelte';
  // INF1500 : entrées à basculer, table de vérité, Karnaugh (≤ 4 variables), et vérification
  // d'une expression simplifiée par Pat (équivalence ligne par ligne).
  import { essayerCompiler, type Compilee } from '#lib/shared/expr.ts';

  let { params: entree = {} }: { params?: Record<string, any> } = $props();
  // Lu une seule fois : SimulationVue remonte le composant quand les paramètres changent.
  const params = untrack(() => entree);

  const sortiesSrc: Record<string, string> = params.sorties && typeof params.sorties === 'object' ? params.sorties : { S: "A·B + C'" };
  const sortiesC = Object.entries(sortiesSrc).map(([nom, src]) => ({ nom, src, c: essayerCompiler(String(src), 'logique') }));
  const entrees: string[] = (
    Array.isArray(params.entrees) && params.entrees.length
      ? params.entrees.map(String)
      : [...new Set(sortiesC.flatMap((s) => ('erreur' in s.c ? [] : s.c.variables)))]
  ).slice(0, 6);
  const nb = entrees.length;
  const karnaughOk = params.karnaugh !== false && nb >= 2 && nb <= 4;
  let masquer = $state(params.masquer_sorties === true);

  let etat = $state<Record<string, number>>(Object.fromEntries(entrees.map((e) => [e, 0])));
  const evalS = (c: Compilee | { erreur: string }, env: Record<string, number>) => {
    if ('erreur' in c) return NaN;
    try {
      return c.eval(env) ? 1 : 0;
    } catch {
      return NaN;
    }
  };
  const rangees = Array.from({ length: 1 << nb }, (_, i) => Object.fromEntries(entrees.map((e, k) => [e, (i >> (nb - 1 - k)) & 1])));
  const indexCourant = $derived(entrees.reduce((acc, e) => (acc << 1) | etat[e], 0));

  // Mode « remplis la table » : Pat propose, puis vérifie.
  let reponses = $state<Record<string, (number | null)[]>>(Object.fromEntries(sortiesC.map((s) => [s.nom, rangees.map(() => null)])));
  let verifie = $state(false);
  const basculerReponse = (nom: string, i: number) => {
    const v = reponses[nom][i];
    reponses[nom][i] = v === null ? 0 : v === 0 ? 1 : null;
    verifie = false;
  };
  const erreurs = $derived(
    verifie ? sortiesC.reduce((n, s) => n + rangees.filter((r, i) => reponses[s.nom][i] !== evalS(s.c, r)).length, 0) : 0
  );

  // Karnaugh : code de Gray
  const gray = (n: number) => Array.from({ length: 1 << n }, (_, i) => i ^ (i >> 1));
  const varsLignes = entrees.slice(0, Math.floor(nb / 2));
  const varsCols = entrees.slice(Math.floor(nb / 2));
  const bits = (v: number, n: number) => v.toString(2).padStart(n, '0');
  let sortieK = $state(sortiesC[0]?.nom ?? '');
  const sK = $derived(sortiesC.find((s) => s.nom === sortieK) ?? sortiesC[0]);
  const envK = (gl: number, gc: number) => {
    const env: Record<string, number> = {};
    varsLignes.forEach((v, k) => (env[v] = (gl >> (varsLignes.length - 1 - k)) & 1));
    varsCols.forEach((v, k) => (env[v] = (gc >> (varsCols.length - 1 - k)) & 1));
    return env;
  };

  // Vérifier une expression simplifiée
  let proposition = $state('');
  let cibleComp = $state(sortiesC[0]?.nom ?? '');
  const comparaison = $derived.by(() => {
    if (!proposition.trim()) return null;
    const c = essayerCompiler(proposition, 'logique');
    if ('erreur' in c) return { erreur: c.erreur };
    const inconnues = c.variables.filter((v) => !entrees.includes(v));
    if (inconnues.length) return { erreur: `Variables inconnues : ${inconnues.join(', ')}` };
    const ref = sortiesC.find((s) => s.nom === cibleComp)!;
    const diff = rangees.map((r, i) => ({ i, r, a: evalS(c, r), b: evalS(ref.c, r) })).filter((x) => x.a !== x.b);
    return { diff };
  });
</script>

<div class="sim">
  <div class="direct">
    <div class="entrees">
      {#each entrees as e}
        <button class="bit" class:un={etat[e]} onclick={() => (etat[e] = etat[e] ? 0 : 1)} aria-pressed={!!etat[e]}>
          <span class="mono">{e}</span><strong>{etat[e]}</strong>
        </button>
      {/each}
    </div>
    <span class="fleche">→</span>
    <div class="sorties">
      {#each sortiesC as s}
        <div class="sortie" class:un={!masquer && evalS(s.c, etat) === 1}>
          <span class="mono">{s.nom} = {s.src}</span>
          <strong>{masquer ? '?' : 'erreur' in s.c ? '!' : evalS(s.c, etat)}</strong>
        </div>
        {#if 'erreur' in s.c}<p class="err petit-texte">{s.nom} : {s.c.erreur}</p>{/if}
      {/each}
    </div>
  </div>

  <div class="tables">
    <div class="bloc">
      <div class="ligne">
        <h4>Table de vérité</h4>
        <span class="espace"></span>
        {#if params.masquer_sorties}
          {#if masquer}
            <button class="bouton petit" onclick={() => (verifie = true)}>Vérifier</button>
            <button class="bouton petit discret" onclick={() => (masquer = false)}>Révéler</button>
          {:else}
            <button class="bouton petit discret" onclick={() => { masquer = true; verifie = false; }}>Remasquer</button>
          {/if}
        {/if}
      </div>
      {#if masquer}<p class="muet petit-texte">Clique sur les cases pour proposer 0 ou 1, puis vérifie.{#if verifie}<strong class:ok={erreurs === 0} class:ko={erreurs > 0}> {erreurs === 0 ? 'Tout juste.' : `${erreurs} case${erreurs > 1 ? 's' : ''} à revoir.`}</strong>{/if}</p>{/if}
      <table>
        <thead><tr>{#each entrees as e}<th class="mono">{e}</th>{/each}{#each sortiesC as s}<th class="mono sortie-col">{s.nom}</th>{/each}</tr></thead>
        <tbody>
          {#each rangees as r, i}
            <tr class:courante={i === indexCourant}>
              {#each entrees as e}<td>{r[e]}</td>{/each}
              {#each sortiesC as s}
                {#if masquer}
                  {@const v = reponses[s.nom][i]}
                  <td class="sortie-col">
                    <button
                      class="case"
                      class:faux={verifie && v !== evalS(s.c, r)}
                      class:juste={verifie && v === evalS(s.c, r)}
                      onclick={() => basculerReponse(s.nom, i)}>{v === null ? '·' : v}</button
                    >
                  </td>
                {:else}
                  <td class="sortie-col" class:un={evalS(s.c, r) === 1}>{evalS(s.c, r)}</td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if karnaughOk && !masquer}
      <div class="bloc">
        <div class="ligne">
          <h4>Karnaugh</h4>
          {#if sortiesC.length > 1}
            <select class="champ petit" bind:value={sortieK}>{#each sortiesC as s}<option>{s.nom}</option>{/each}</select>
          {/if}
        </div>
        <table class="karnaugh">
          <thead>
            <tr>
              <th class="coin mono">{varsLignes.join('')} \ {varsCols.join('')}</th>
              {#each gray(varsCols.length) as gc}<th class="mono">{bits(gc, varsCols.length)}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each gray(varsLignes.length) as gl}
              <tr>
                <th class="mono">{bits(gl, varsLignes.length)}</th>
                {#each gray(varsCols.length) as gc}
                  {@const v = evalS(sK.c, envK(gl, gc))}
                  <td class:un={v === 1}>{v}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
        <p class="muet petit-texte">Lignes et colonnes en code de Gray : deux cases voisines ne diffèrent que d'une variable (bords compris).</p>
      </div>
    {/if}
  </div>

  {#if !masquer}
    <div class="bloc">
      <h4>Ta version simplifiée</h4>
      <div class="ligne">
        {#if sortiesC.length > 1}<select class="champ petit" bind:value={cibleComp}>{#each sortiesC as s}<option>{s.nom}</option>{/each}</select>{/if}
        <input class="champ mono" placeholder="ex. A·B + A'·C" bind:value={proposition} spellcheck="false" />
      </div>
      {#if comparaison}
        {#if 'erreur' in comparaison}<p class="err petit-texte">{comparaison.erreur}</p>
        {:else if comparaison.diff.length === 0}<p class="ok petit-texte">Équivalente sur les {rangees.length} lignes.</p>
        {:else}
          <p class="ko petit-texte">Diffère sur {comparaison.diff.length} ligne{comparaison.diff.length > 1 ? 's' : ''} :
            {#each comparaison.diff.slice(0, 6) as d}<span class="mono"> {entrees.map((e) => d.r[e]).join('')} (toi {d.a}, attendu {d.b})</span>{/each}
          </p>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .sim {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .direct {
    display: flex;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
  }
  .entrees,
  .sorties {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .sorties {
    flex-direction: column;
  }
  .bit {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 3.2rem;
    padding: 0.4rem 0.6rem;
    border-radius: 8px;
    border: 2px solid var(--bord-fort);
    background: var(--surface);
    cursor: pointer;
  }
  .bit strong,
  .sortie strong {
    font-family: var(--police-mono);
    font-size: 1.3rem;
  }
  .bit.un {
    border-color: var(--f-solide);
    background: var(--f-solide-doux);
    color: var(--f-solide);
  }
  .fleche {
    font-size: 1.5rem;
    color: var(--encre-3);
  }
  .sortie {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.4rem 0.8rem;
    border-radius: 8px;
    border: 2px solid var(--bord-fort);
    background: var(--surface);
  }
  .sortie.un {
    border-color: var(--or);
    background: var(--or-doux);
  }
  .tables {
    display: flex;
    gap: 1.5rem;
    flex-wrap: wrap;
    align-items: flex-start;
  }
  h4 {
    margin: 0 0 0.4rem;
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--encre-3);
  }
  table {
    border-collapse: collapse;
    font-family: var(--police-mono);
    font-size: 0.9rem;
  }
  th,
  td {
    padding: 0.2rem 0.65rem;
    text-align: center;
    border-bottom: 1px solid var(--bord);
  }
  th {
    color: var(--encre-2);
  }
  .sortie-col {
    border-left: 2px solid var(--bord-fort);
  }
  td.un {
    color: var(--or);
    font-weight: 700;
  }
  tr.courante td {
    background: var(--accent-doux);
  }
  .case {
    width: 2rem;
    border: 1px dashed var(--bord-fort);
    background: var(--surface);
    border-radius: 4px;
    cursor: pointer;
    font-family: var(--police-mono);
  }
  .case.juste {
    border: 1px solid var(--ok);
    color: var(--ok);
  }
  .case.faux {
    border: 1px solid var(--danger);
    color: var(--danger);
    background: var(--danger-doux);
  }
  .karnaugh td,
  .karnaugh th {
    border: 1px solid var(--bord);
    min-width: 2.6rem;
  }
  .karnaugh td.un {
    background: var(--or-doux);
  }
  .coin {
    font-size: 0.75rem;
  }
  .champ.petit {
    width: auto;
    padding: 0.2em 0.4em;
  }
  .bloc .ligne .champ.mono {
    flex: 1;
  }
  .err {
    color: var(--danger);
    margin: 0;
  }
  .ok {
    color: var(--ok);
  }
  .ko {
    color: var(--danger);
  }
</style>
