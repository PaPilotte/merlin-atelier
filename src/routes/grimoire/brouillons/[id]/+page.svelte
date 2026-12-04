<script lang="ts">
  import { goto } from '$app/navigation';
  import { api } from '#lib/client/api.ts';

  let { data } = $props();
  const b = data.brouillon;

  type Zone = 'suggestion' | 'decoule' | 'mene' | 'ecarte';
  type Chip = { slug: string; titre: string; zone: Zone; confirme: boolean };

  // Chaque lien suggéré par Merlin part dans sa zone proposée mais « en attente » (pointillé) :
  // c'est en le glissant (ou en confirmant) que Pat se l'approprie. Limite connue du v1 :
  // les groupes conjonctifs « A + B » de decoule_de sont aplatis en liens simples ;
  // regrouper plusieurs prérequis en un seul raisonnement se fait ensuite depuis la carte complète.
  let chips = $state<Chip[]>([
    ...b.decouleDe.flat().map((s) => ({ slug: s, titre: data.existants[s] ?? s, zone: 'decoule' as Zone, confirme: false })),
    ...b.meneA.map((s) => ({ slug: s, titre: data.existants[s] ?? s, zone: 'mene' as Zone, confirme: false }))
  ]);
  let pieges = $state(b.pieges.map((p) => ({ texte: p.texte, inclus: true })));
  let titre = $state(b.titrePropose);
  let explication = $state('');
  let nouveauPiege = $state('');
  let ajoutSlug = $state('');
  let erreur = $state('');
  let enCours = $state(false);
  let montrerRepere = $state(false);

  const candidatsAjout = $derived(
    Object.entries(data.existants as Record<string, string>)
      .filter(([slug]) => !chips.some((c) => c.slug === slug))
      .sort((a, b2) => a[1].localeCompare(b2[1], 'fr'))
  );

  function deposer(e: DragEvent, zone: Zone) {
    e.preventDefault();
    const slug = e.dataTransfer?.getData('text/plain');
    if (!slug) return;
    chips = chips.map((c) => (c.slug === slug ? { ...c, zone, confirme: true } : c));
  }
  function confirmer(slug: string) {
    chips = chips.map((c) => (c.slug === slug ? { ...c, confirme: true } : c));
  }
  function ajouter(zone: Zone) {
    if (!ajoutSlug) return;
    chips = [...chips, { slug: ajoutSlug, titre: data.existants[ajoutSlug] ?? ajoutSlug, zone, confirme: true }];
    ajoutSlug = '';
  }
  function ajouterPiege() {
    if (!nouveauPiege.trim()) return;
    pieges = [...pieges, { texte: nouveauPiege.trim(), inclus: true }];
    nouveauPiege = '';
  }

  async function approuver() {
    if (!explication.trim()) {
      erreur = "Écris au moins une courte explication dans tes mots — même imparfaite. C'est à toi de la formuler, pas à Merlin.";
      return;
    }
    erreur = '';
    enCours = true;
    try {
      const r = await api<{ slug: string }>(`/api/grimoire/brouillons/${b.id}/approuver`, {
        method: 'POST',
        json: {
          explicationFinale: explication,
          titre,
          decouleDe: chips.filter((c) => c.zone === 'decoule').map((c) => [c.slug]),
          meneA: chips.filter((c) => c.zone === 'mene').map((c) => c.slug),
          pieges: pieges.filter((p) => p.inclus).map((p) => ({ texte: p.texte }))
        }
      });
      goto(`/grimoire/n/${r.slug}`);
    } catch (e) {
      erreur = (e as Error).message;
    } finally {
      enCours = false;
    }
  }

  async function rejeter() {
    enCours = true;
    try {
      await api(`/api/grimoire/brouillons/${b.id}/rejeter`, { method: 'POST' });
      goto('/grimoire');
    } finally {
      enCours = false;
    }
  }
</script>

<div class="page">
  <p class="muet petit-texte">
    Merlin a proposé cette notion comme repère de travail — rien n'est écrit dans ton grimoire avant que tu approuves.
    Écris ta propre explication, organise les liens suggérés (glisse-les entre les zones, ou confirme-les sur place), puis approuve ou écarte.
  </p>

  <input class="champ titre" bind:value={titre} aria-label="Titre de la notion" />

  <div class="colonnes">
    <section>
      <h3>Ton explication</h3>
      <textarea class="champ explication" bind:value={explication} placeholder="Dans tes mots : qu'est-ce que ça veut dire, pourquoi c'est vrai, comment tu t'en souviens ?" rows={8}></textarea>
      <button class="bouton petit discret" onclick={() => (montrerRepere = !montrerRepere)}>{montrerRepere ? 'Cacher' : 'Voir'} le repère de Merlin</button>
      {#if montrerRepere}
        <blockquote class="repere muet petit-texte">{b.explicationBrouillon}</blockquote>
      {/if}
      {#if b.lacunes.length}
        <div class="lacunes">
          <strong class="petit-texte">Merlin a flagué comme possiblement manquant :</strong>
          <ul class="petit-texte">{#each b.lacunes as l}<li>{l}</li>{/each}</ul>
        </div>
      {/if}
    </section>

    <section>
      <h3>Organiser les liens</h3>
      <div class="zones">
        <div class="zone" role="list" aria-label="Suggestions non placées" ondragover={(e) => e.preventDefault()} ondrop={(e) => deposer(e, 'suggestion')}>
          <h4>Suggestions</h4>
          {#each chips.filter((c) => c.zone === 'suggestion') as c}
            <span class="chip" draggable="true" role="button" tabindex={0} ondragstart={(e) => e.dataTransfer?.setData('text/plain', c.slug)}>{c.titre}</span>
          {/each}
        </div>
        <div class="zone" role="list" aria-label="Découle de" ondragover={(e) => e.preventDefault()} ondrop={(e) => deposer(e, 'decoule')}>
          <h4>⇐ Découle de</h4>
          {#each chips.filter((c) => c.zone === 'decoule') as c}
            <span class="chip" class:attente={!c.confirme} draggable="true" role="button" tabindex={0} ondragstart={(e) => e.dataTransfer?.setData('text/plain', c.slug)}>
              {c.titre}
              {#if !c.confirme}<button class="confirmer" onclick={() => confirmer(c.slug)} title="Confirmer">✓</button>{/if}
            </span>
          {/each}
          <div class="ajout">
            <select class="champ petit" bind:value={ajoutSlug}><option value="">+ ajouter…</option>{#each candidatsAjout as [slug, t]}<option value={slug}>{t}</option>{/each}</select>
            <button class="bouton petit discret" onclick={() => ajouter('decoule')}>Ajouter</button>
          </div>
        </div>
        <div class="zone" role="list" aria-label="Mène à" ondragover={(e) => e.preventDefault()} ondrop={(e) => deposer(e, 'mene')}>
          <h4>⇒ Mène à</h4>
          {#each chips.filter((c) => c.zone === 'mene') as c}
            <span class="chip" class:attente={!c.confirme} draggable="true" role="button" tabindex={0} ondragstart={(e) => e.dataTransfer?.setData('text/plain', c.slug)}>
              {c.titre}
              {#if !c.confirme}<button class="confirmer" onclick={() => confirmer(c.slug)} title="Confirmer">✓</button>{/if}
            </span>
          {/each}
          <div class="ajout">
            <select class="champ petit" bind:value={ajoutSlug}><option value="">+ ajouter…</option>{#each candidatsAjout as [slug, t]}<option value={slug}>{t}</option>{/each}</select>
            <button class="bouton petit discret" onclick={() => ajouter('mene')}>Ajouter</button>
          </div>
        </div>
        <div class="zone ecarte" role="list" aria-label="Écarté" ondragover={(e) => e.preventDefault()} ondrop={(e) => deposer(e, 'ecarte')}>
          <h4>Écarté</h4>
          {#each chips.filter((c) => c.zone === 'ecarte') as c}
            <span class="chip" draggable="true" role="button" tabindex={0} ondragstart={(e) => e.dataTransfer?.setData('text/plain', c.slug)}>{c.titre}</span>
          {/each}
        </div>
      </div>

      <h3>Pièges vus</h3>
      <ul class="pieges">
        {#each pieges as p, i}
          <li><label><input type="checkbox" bind:checked={p.inclus} /> <input class="champ" bind:value={pieges[i].texte} /></label></li>
        {/each}
      </ul>
      <div class="ajout">
        <input class="champ" placeholder="Ajouter un piège…" bind:value={nouveauPiege} onkeydown={(e) => e.key === 'Enter' && ajouterPiege()} />
        <button class="bouton petit discret" onclick={ajouterPiege}>Ajouter</button>
      </div>
    </section>
  </div>

  {#if erreur}<p class="erreur">{erreur}</p>{/if}
  <div class="actions">
    <button class="bouton" disabled={enCours} onclick={approuver}>Approuver et écrire dans le grimoire</button>
    <button class="bouton discret" disabled={enCours} onclick={rejeter}>Écarter ce brouillon</button>
  </div>
</div>

<style>
  .page { max-width: 980px; margin: 0 auto; padding: 1.2rem 1.4rem 3rem; display: flex; flex-direction: column; gap: 0.9rem; }
  .titre { font-size: 1.2rem; font-weight: 600; padding: 0.4rem 0.6rem; }
  .colonnes { display: grid; grid-template-columns: 1fr 1fr; gap: 1.4rem; }
  @media (max-width: 860px) { .colonnes { grid-template-columns: 1fr; } }
  h3 { font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--encre-3); margin: 0.2rem 0 0.5rem; }
  h4 { font-size: 0.78rem; margin: 0 0 0.4rem; color: var(--encre-2); }
  .explication { width: 100%; resize: vertical; padding: 0.6rem; }
  .repere { border-left: 2px solid var(--bord-fort); padding: 0.4rem 0.7rem; margin: 0.5rem 0; }
  .lacunes { margin-top: 0.5rem; padding: 0.5rem 0.7rem; background: var(--f-fragile-doux); border-radius: var(--r-petit); }
  .lacunes ul { margin: 0.2rem 0 0 1.1rem; }
  .zones { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; margin-bottom: 1rem; }
  .zone { min-height: 70px; border: 1px dashed var(--bord-fort); border-radius: var(--r-petit); padding: 0.5rem; display: flex; flex-direction: column; gap: 0.3rem; align-content: flex-start; }
  .zone.ecarte { opacity: 0.6; }
  .chip { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.25rem 0.55rem; border-radius: 999px; border: 1px solid var(--bord-fort); background: var(--surface-2); font-size: 0.82rem; cursor: grab; width: fit-content; }
  .chip.attente { border-style: dashed; color: var(--encre-2); }
  .confirmer { border: none; background: none; cursor: pointer; color: var(--accent); font-weight: 700; padding: 0; }
  .ajout { display: flex; gap: 0.3rem; margin-top: 0.3rem; }
  .pieges { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.3rem; }
  .pieges label { display: flex; align-items: center; gap: 0.4rem; }
  .pieges .champ { flex: 1; }
  .erreur { color: var(--f-fragile); font-size: 0.88rem; }
  .actions { display: flex; gap: 0.6rem; }
</style>
