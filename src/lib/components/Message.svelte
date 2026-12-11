<script lang="ts">
  import Markdown from './Markdown.svelte';
  import Icone from './Icone.svelte';
  import { lirePensee } from '#lib/markdown.ts';
  import type { Cible, Etape, MessageChat } from '#lib/shared/types.ts';

  let {
    m,
    titres,
    existants,
    enDirect = false,
    outilsDirect = [],
    commentaires = [],
    reflechit = false,
    onouvrir,
    onrepondre,
    onaction,
    peutEcouter = false,
    ecoute = 'repos'
  }: {
    /** copier (tous), modifier ou supprimer (messages de Pat) */
    onaction?: (a: 'copier' | 'modifier' | 'supprimer' | 'ecouter') => void;
    /** la voix de Merlin est disponible : un bouton « Écouter » sous ses messages */
    peutEcouter?: boolean;
    ecoute?: 'repos' | 'charge' | 'lit';
    /** Pat répond à une demande de Merlin (approbation d'une commande, question) */
    onrepondre?: (id: string, reponse: string) => void;
    m: Pick<MessageChat, 'role' | 'contenu' | 'outils' | 'pieces' | 'statut' | 'cree' | 'extras'>;
    /** ouvre dans le panneau ce que Merlin a montré pendant ce tour */
    onouvrir?: (c: Cible) => void;
    titres: Record<string, string>;
    existants: Set<string>;
    enDirect?: boolean;
    outilsDirect?: { id: string; nom: string; resume: string; fini: boolean }[];
    commentaires?: string[];
    reflechit?: boolean;
  } = $props();

  const pensee = $derived(m.role === 'user' ? lirePensee(m.contenu) : null);
  const outils = $derived(enDirect ? outilsDirect : m.outils.map((o) => ({ ...o, fini: true, id: '' })));
  let ouvert = $state(false);
  const cibles = $derived(m.extras?.cibles ?? []);
  const libelleCible = (c: Cible) =>
    c.genre === 'simulation'
      ? c.titre || c.slug.replace(/-/g, ' ')
      : c.genre === 'notion'
        ? titres[c.slug] ?? c.slug
        : c.genre === 'markdown'
          ? c.titre || 'Note'
          : c.genre === 'depot'
            ? c.titre || 'Pièce déposée'
            : c.slug;
  const genreCible = { simulation: 'Simulation', notion: 'Notion', depot: 'Pièce', seance: 'Séance', markdown: 'Note' } as const;
  const iconeCible = { simulation: 'simulation', notion: 'grimoire', depot: 'fichier', seance: 'histoire', markdown: 'liste' } as const;
  // ─── Le déroulé du tour : ce que Merlin pense, lance, demande, et ce qui coince ───
  const deroule = $derived<Etape[]>(m.extras?.deroule ?? []);
  const demandes = $derived(
    deroule.filter((e): e is Extract<Etape, { genre: 'approbation' | 'question' }> => (e.genre === 'approbation' || e.genre === 'question') && (e.etat === 'attente' || e.etat === 'envoi'))
  );
  const alertes = $derived(deroule.filter((e): e is Extract<Etape, { genre: 'alerte' }> => e.genre === 'alerte'));
  const etapes = $derived(deroule.filter((e) => e.genre !== 'alerte' && !demandes.includes(e as never)));
  const nOutils = $derived(deroule.filter((e) => e.genre === 'outil').length);
  const nEchecs = $derived(deroule.filter((e) => e.genre === 'outil' && e.etat === 'echec').length);
  const nDemandes = $derived(deroule.filter((e) => e.genre === 'approbation' || e.genre === 'question').length);
  let voirDeroule = $state(false);
  let toutVoir = $state(false);
  // en direct, le déroulé se lit au fil de l'eau ; une fois fini, il se replie en une ligne
  const deplie = $derived(enDirect || voirDeroule);
  const visibles = $derived(toutVoir || !enDirect ? etapes : etapes.slice(-6));
  const queue = (t: string, n: number) => (t.length > n ? '…' + t.slice(-n) : t);
  const CHOIX: Record<string, string> = { once: 'Une fois', session: 'Pour cette séance', always: 'Toujours', deny: 'Refuser' };
  let libres = $state<Record<string, string>>({});
  const nombre = (n?: number) => (n == null ? '' : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.0', '').replace('.', ',')} k` : String(n));
  const heure = $derived(m.cree ? new Date(m.cree).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' }) : '');
</script>

<div class="message {m.role}" class:vivant={enDirect}>
  {#if m.role === 'assistant'}<div class="avatar" aria-hidden="true"><img src="/icones/merlin-avatar.png" alt="" width="36" height="36" /></div>{/if}
  <div class="bulle">
    {#if m.pieces.length}
      <div class="pieces">
        {#each m.pieces as p}
          <a class="piece" href="/depot?id={p.id}" target="_blank">
            {#if p.genre === 'image'}<img src="/api/depot/{p.id}/mini?l=320" alt={p.nom} />{:else}<Icone nom={p.genre === 'code' ? 'code' : 'fichier'} /> <span>{p.nom}</span>{/if}
          </a>
        {/each}
      </div>
    {/if}

    {#if deroule.length}
      <div class="deroule" class:deplie>
        {#if !enDirect}
          <button class="resume-outils" onclick={() => (voirDeroule = !voirDeroule)} aria-expanded={voirDeroule}>
            <span class="fil-ic" aria-hidden="true">✦</span>
            {nOutils ? `${nOutils} outil${nOutils > 1 ? 's' : ''}` : 'Réflexion'}{nEchecs ? ` · ${nEchecs} échec${nEchecs > 1 ? 's' : ''}` : ''}{nDemandes ? ` · ${nDemandes} demande${nDemandes > 1 ? 's' : ''}` : ''}
            {#if m.extras?.modele}<span class="muet">· {m.extras.modele}</span>{/if}
            {#if m.extras?.usage?.entree}<span class="muet">· {nombre(m.extras.usage.entree)} → {nombre(m.extras.usage.sortie)} jetons</span>{/if}
            <span class="chevron" class:ouvert={voirDeroule}>›</span>
          </button>
        {/if}
        {#if deplie && visibles.length}
          <ol class="etapes" aria-label="Déroulé du travail de Merlin" aria-live={enDirect ? 'polite' : 'off'}>
            {#if enDirect && etapes.length > visibles.length}
              <li class="plus"><button onclick={() => (toutVoir = true)}>… {etapes.length - visibles.length} étape{etapes.length - visibles.length > 1 ? 's' : ''} plus tôt</button></li>
            {/if}
            {#each visibles as e}
              {#if e.genre === 'pensee'}
                <li class="e-pensee"><span class="ic" aria-hidden="true">✦</span><em>{enDirect ? queue(e.texte, 240) : e.texte}</em></li>
              {:else if e.genre === 'commentaire'}
                <li class="e-comm"><span class="ic" aria-hidden="true">❧</span><span>{e.texte}</span></li>
              {:else if e.genre === 'outil'}
                <li class="e-outil {e.etat}">
                  <span class="ic" aria-hidden="true">{#if e.etat === 'encours'}<span class="tourne"><Icone nom="sablier" taille={13} /></span>{:else if e.etat === 'ok'}✓{:else}✗{/if}</span>
                  <span class="corps"><strong>{e.nom}</strong> <span class="mono">{e.resume}</span>
                    {#if e.detail}<details><summary>{e.etat === 'echec' ? 'pourquoi' : 'résultat'}</summary><pre>{e.detail}</pre></details>{/if}</span>
                </li>
              {:else if e.genre === 'approbation'}
                <li class="e-demande {e.etat}"><span class="ic" aria-hidden="true">✋</span><span class="corps">Commande {e.etat === 'accordee' ? `autorisée (${CHOIX[e.reponse ?? ''] ?? e.reponse})` : e.etat === 'refusee' ? 'refusée' : 'expirée sans réponse'} : <code>{queue(e.commande, 120)}</code></span></li>
              {:else if e.genre === 'question'}
                <li class="e-demande {e.etat}"><span class="ic" aria-hidden="true">?</span><span class="corps">{e.question} → {e.reponse ?? (e.etat === 'expiree' ? 'sans réponse' : '…')}</span></li>
              {/if}
            {/each}
          </ol>
        {/if}
      </div>
    {:else if outils.length || (enDirect && (reflechit || commentaires.length))}
      <div class="outils">
        <button class="resume-outils" onclick={() => (ouvert = !ouvert)} aria-expanded={ouvert}>
          {#if enDirect && outils.some((o) => !o.fini)}<span class="tourne"><Icone nom="sablier" taille={13} /></span>{/if}
          {#if outils.length}
            {[...new Set(outils.map((o) => o.nom))].join(' · ')}
            <span class="muet">({outils.length})</span>
          {:else if reflechit}<span class="muet">réfléchit…</span>{/if}
          <span class="chevron" class:ouvert>›</span>
        </button>
        {#if ouvert}
          <ul>
            {#each outils as o}<li class:encours={!o.fini}><strong>{o.nom}</strong> <span class="mono">{o.resume}</span></li>{/each}
          </ul>
        {/if}
        {#each commentaires as c}<p class="commentaire">{c}</p>{/each}
      </div>
    {/if}

    {#each demandes as d (d.id)}
      <div class="demande" class:envoi={d.etat === 'envoi'} role="group" aria-label={d.genre === 'approbation' ? 'Merlin demande ton accord' : 'Merlin te pose une question'}>
        {#if d.genre === 'approbation'}
          <p class="titre-demande"><span aria-hidden="true">✋</span> Merlin demande ton accord pour lancer une commande</p>
          {#if d.description}<p class="pourquoi">{d.description}</p>{/if}
          <pre class="commande">{d.commande}</pre>
          <div class="choix">
            {#each d.choix as c}
              <button class="bouton petit" class:principal={c === 'once'} class:danger={c === 'deny'} disabled={d.etat === 'envoi' || !onrepondre} onclick={() => onrepondre?.(d.id, c)}>{CHOIX[c] ?? c}</button>
            {/each}
          </div>
        {:else}
          <p class="titre-demande"><span aria-hidden="true">?</span> {d.question}</p>
          {#if d.options.length}
            <div class="choix">
              {#each d.options as o}<button class="bouton petit" disabled={d.etat === 'envoi' || !onrepondre} onclick={() => onrepondre?.(d.id, o)}>{o}</button>{/each}
            </div>
          {/if}
          <form class="libre" onsubmit={(ev) => (ev.preventDefault(), libres[d.id]?.trim() && onrepondre?.(d.id, libres[d.id]))}>
            <input class="champ" placeholder="Ta réponse…" bind:value={libres[d.id]} disabled={d.etat === 'envoi'} />
            <button class="bouton principal petit" disabled={!libres[d.id]?.trim() || d.etat === 'envoi'}>Répondre</button>
          </form>
        {/if}
        {#if d.etat === 'envoi'}<p class="muet petit-texte">Je transmets à Merlin…</p>{/if}
      </div>
    {/each}
    {#each alertes as a}<p class="alerte-tour"><span aria-hidden="true">⚠</span> {a.texte}</p>{/each}

    {#if pensee}
      <div class="pensee">
        {#if pensee.reponse}<span class="lettre">{pensee.reponse}</span>{/if}
        {#if pensee.confiance != null}
          <span class="conf" title="Confiance">
            <span class="jauge"><i style="width:{pensee.confiance}%"></i></span>
            <span class="mono">{pensee.confiance}%</span>
          </span>
        {/if}
        {#if pensee.pensee}<p>{pensee.pensee}</p>{/if}
      </div>
    {:else if m.role === 'user'}
      <p class="texte-user">{m.contenu}</p>
    {:else if m.contenu}
      <Markdown source={m.contenu} {existants} {titres} />
    {:else if enDirect}
      <p class="attente"><span></span><span></span><span></span></p>
    {/if}
    {#if enDirect && m.contenu}<span class="curseur" aria-hidden="true"></span>{/if}

    {#if cibles.length && onouvrir}
      <div class="montres">
        {#each cibles as c}
          <button class="montre {c.genre}" onclick={() => onouvrir(c)}>
            <span class="ic"><Icone nom={iconeCible[c.genre]} taille={20} /></span>
            <span class="txt"><small>{genreCible[c.genre]}</small><span>{libelleCible(c)}</span></span>
            <span class="ouvrir">Ouvrir <span aria-hidden="true">›</span></span>
          </button>
        {/each}
      </div>
    {/if}

    {#if m.statut !== 'ok'}
      <p class="statut {m.statut}">{m.statut === 'interrompu' ? 'Interrompu.' : m.statut === 'incomplet' ? 'Réponse incomplète (budget d’itérations atteint).' : 'Erreur.'}</p>
    {/if}
    {#if !enDirect && (heure || onaction)}
      <div class="pied">
        {#if onaction}
          <button class="action" onclick={() => onaction('copier')} aria-label="Copier" title="Copier"><Icone nom="copier" taille={14} /></button>
          {#if peutEcouter && m.role === 'assistant' && m.contenu.trim()}
            <button class="action ecoute" class:actif={ecoute !== 'repos'} onclick={() => onaction('ecouter')} aria-label={ecoute === 'repos' ? 'Écouter ce message' : 'Arrêter la lecture'} title={ecoute === 'repos' ? 'Écouter ce message' : 'Arrêter la lecture'} aria-pressed={ecoute !== 'repos'}>
              {#if ecoute === 'charge'}<span class="tourne"><Icone nom="sablier" taille={14} /></span>{:else if ecoute === 'lit'}<Icone nom="stop" taille={14} />{:else}<Icone nom="volume" taille={14} />{/if}
              <span class="libelle-action">{ecoute === 'repos' ? 'Écouter' : ecoute === 'charge' ? 'Un instant…' : 'Arrêter'}</span>
            </button>
          {/if}
          {#if m.role === 'user'}
            <button class="action" onclick={() => onaction('modifier')} aria-label="Modifier" title="Modifier et renvoyer"><Icone nom="crayon" taille={14} /></button>
            <button class="action" onclick={() => onaction('supprimer')} aria-label="Supprimer" title="Supprimer ce message et sa réponse"><Icone nom="poubelle" taille={14} /></button>
          {/if}
        {/if}
        {#if heure}<span class="heure muet">{heure}</span>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .message {
    display: flex;
    gap: 0.75rem;
    max-width: 780px;
    margin: 0 auto;
    width: 100%;
  }
  .message.user {
    justify-content: flex-end;
  }
  .avatar {
    flex-shrink: 0;
  }
  /* Merlin en pixel art, éclairé par la chandelle ; la lueur vacille pendant qu'il travaille */
  .avatar img {
    display: block;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    image-rendering: pixelated;
    border: 1px solid color-mix(in srgb, var(--or) 55%, var(--bord-fort));
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--fond) 70%, transparent), 0 2px 14px color-mix(in srgb, var(--or) 30%, transparent);
  }
  .vivant .avatar img {
    animation: chandelle 2.4s ease-in-out infinite alternate;
  }
  @keyframes chandelle {
    0% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--fond) 70%, transparent), 0 0 10px color-mix(in srgb, var(--or) 30%, transparent); }
    45% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--fond) 70%, transparent), 0 0 22px color-mix(in srgb, var(--or) 55%, transparent); }
    100% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--fond) 70%, transparent), 0 0 15px color-mix(in srgb, var(--or) 40%, transparent); }
  }
  .bulle {
    position: relative;
    min-width: 0;
    max-width: 100%;
  }
  .assistant .bulle {
    flex: 1;
    padding-top: 0.2rem;
    font-size: 1.06rem;
    line-height: 1.6;
  }
  /* Les réponses de Merlin s'ouvrent sur une lettrine, comme une page de grimoire */
  .assistant .bulle :global(.prose > p:first-child::first-letter) {
    font-family: var(--police-titre);
    font-size: 1.75em;
    line-height: 0.8;
    margin-right: 0.03em;
    color: var(--accent);
    text-shadow: 0 0 14px color-mix(in srgb, var(--or) 35%, transparent);
  }
  /* Tes messages : un billet glissé dans le livre (et non plus une boîte brune) */
  .user .bulle {
    background: var(--billet);
    border: 1px solid var(--billet-bord);
    border-left: 3px solid color-mix(in srgb, var(--billet-bord) 60%, var(--accent));
    color: var(--encre);
    padding: 0.55rem 0.9rem;
    border-radius: 4px 14px 14px 4px;
    max-width: 85%;
    box-shadow: 0 1px 0 color-mix(in srgb, var(--encre) 6%, transparent), 0 6px 18px rgb(0 0 0 / 0.12);
  }
  .texte-user {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .pieces {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
    margin-bottom: 0.4rem;
  }
  .piece {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.85rem;
    color: var(--encre);
    text-decoration: none;
    background: var(--surface);
    border-radius: 8px;
    padding: 0.25rem 0.5rem;
  }
  .piece img {
    max-width: 220px;
    max-height: 180px;
    border-radius: 8px;
    display: block;
    margin: -0.25rem -0.5rem;
  }
  .outils {
    margin-bottom: 0.4rem;
  }
  .resume-outils {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.84rem;
    font-style: italic;
    min-height: 1.9rem;
    color: var(--encre-2);
    background: var(--fond-2);
    border: 1px solid var(--bord);
    border-radius: 999px;
    padding: 0.15rem 0.6rem;
    cursor: pointer;
  }
  .chevron {
    transition: transform 0.15s;
  }
  .chevron.ouvert {
    transform: rotate(90deg);
  }
  .tourne {
    display: inline-flex;
    animation: tourne 1.4s linear infinite;
  }
  @keyframes tourne {
    to {
      transform: rotate(360deg);
    }
  }
  .outils ul {
    margin: 0.35rem 0 0;
    padding-left: 1rem;
    font-size: 0.8rem;
    color: var(--encre-2);
  }
  .outils li.encours {
    color: var(--accent-encre);
  }
  .commentaire {
    margin: 0.3rem 0 0;
    font-size: 0.85rem;
    font-style: italic;
    color: var(--encre-3);
  }
  .pensee {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .pensee .lettre {
    min-width: 1.9rem;
    height: 1.9rem;
    padding: 0 0.4rem;
    border-radius: 7px;
    background: var(--accent);
    color: var(--sur-accent);
    display: grid;
    place-items: center;
    font-family: var(--police-titre);
    font-size: 1.15rem;
  }
  .conf {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.8rem;
  }
  .jauge {
    width: 70px;
    height: 6px;
    background: var(--surface);
    border-radius: 3px;
    overflow: hidden;
  }
  .jauge i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .pensee p {
    margin: 0;
    width: 100%;
    white-space: pre-wrap;
  }
  .montres {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0.7rem 0 0.2rem;
  }
  .montre {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    max-width: 460px;
    padding: 0.55rem 0.8rem 0.55rem 0.55rem;
    border: 1px solid var(--bord-fort);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--ombre);
    text-align: left;
    cursor: pointer;
    color: var(--encre);
    transition: border-color 0.15s, transform 0.15s;
  }
  .montre:hover {
    border-color: var(--accent);
  }
  .montre:active {
    transform: scale(0.99);
  }
  .montre .ic {
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    flex-shrink: 0;
    border-radius: 10px;
    background: var(--accent-doux);
    color: var(--accent-encre);
  }
  .montre.simulation .ic {
    background: linear-gradient(135deg, var(--accent-doux), var(--or-doux));
  }
  .montre .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
    line-height: 1.25;
  }
  .montre .txt span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .montre small {
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--encre-3);
  }
  .montre .ouvrir {
    font-size: 0.85rem;
    color: var(--accent-encre);
    white-space: nowrap;
  }
  .statut {
    font-size: 0.82rem;
    margin: 0.3rem 0 0;
    color: var(--f-fragile);
  }
  .statut.erreur {
    color: var(--danger);
  }
  .pied {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.1rem;
    margin-top: 0.2rem;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .message:hover .pied,
  .pied:focus-within {
    opacity: 1;
  }
  .heure {
    font-size: 0.7rem;
    margin-left: 0.3rem;
  }
  .action {
    display: grid;
    place-items: center;
    width: 1.9rem;
    height: 1.9rem;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--encre-3);
    cursor: pointer;
  }
  .action.ecoute {
    width: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0 0.6rem;
  }
  .action.ecoute.actif {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .libelle-action {
    font-size: 0.78rem;
  }
  .action:hover {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  /* Pas de survol au doigt : les actions restent visibles, discrètement. */
  @media (hover: none) {
    .pied {
      opacity: 0.7;
    }
  }
  @media (max-width: 860px) {
    .message {
      gap: 0.55rem;
    }
    .avatar img {
      width: 26px;
      height: 26px;
      border-radius: 7px;
    }
    .assistant .bulle {
      font-size: 1.03rem;
    }
    .user .bulle {
      max-width: 90%;
    }
  }
  .curseur {
    display: inline-block;
    width: 0.45em;
    height: 1em;
    border-radius: 1px;
    background: var(--accent);
    box-shadow: 0 0 8px var(--accent);
    vertical-align: -0.15em;
    animation: clign 1s steps(2) infinite;
  }
  @keyframes clign {
    50% {
      opacity: 0;
    }
  }
  .attente {
    display: flex;
    gap: 4px;
    margin: 0.4rem 0;
  }
  .attente span {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    animation: saute 1.2s infinite;
  }
  .attente span:nth-child(2) {
    animation-delay: 0.15s;
  }
  .attente span:nth-child(3) {
    animation-delay: 0.3s;
  }
  @keyframes saute {
    30% {
      transform: translateY(-4px);
      opacity: 1;
    }
    0%,
    60%,
    100% {
      opacity: 0.4;
    }
  }

  /* ─── Le déroulé : des notes de marge le long d'un filet doré ─── */
  .deroule {
    margin-bottom: 0.55rem;
  }
  .fil-ic {
    color: var(--or);
  }
  .etapes {
    list-style: none;
    margin: 0.35rem 0 0;
    padding: 0.1rem 0 0.1rem 0.9rem;
    border-left: 1px solid color-mix(in srgb, var(--or) 45%, transparent);
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    font-size: 0.86rem;
    color: var(--encre-2);
  }
  .etapes li {
    display: flex;
    gap: 0.45rem;
    align-items: baseline;
    min-width: 0;
  }
  .etapes .ic {
    flex: 0 0 1rem;
    text-align: center;
    color: var(--or);
    font-size: 0.85em;
  }
  .e-pensee em {
    color: var(--encre-3);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .e-comm {
    font-style: italic;
  }
  .e-outil .corps {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .e-outil.ok .ic {
    color: var(--ok);
  }
  .e-outil.echec,
  .e-outil.echec .ic {
    color: var(--danger);
  }
  .e-outil.encours {
    color: var(--accent-encre);
  }
  .e-outil details {
    margin-top: 0.15rem;
  }
  .e-outil summary {
    cursor: pointer;
    color: var(--encre-3);
    font-size: 0.8rem;
  }
  .e-outil pre,
  .commande {
    margin: 0.25rem 0 0;
    padding: 0.5rem 0.65rem;
    max-height: 14rem;
    overflow: auto;
    background: var(--code-fond);
    color: var(--code-encre);
    border-radius: var(--r-petit);
    font-family: var(--police-mono);
    font-size: 0.78rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .e-demande.refusee,
  .e-demande.expiree {
    color: var(--encre-3);
  }
  .e-demande code {
    font-size: 0.8em;
  }
  .plus button {
    border: none;
    background: none;
    padding: 0;
    color: var(--encre-3);
    font-style: italic;
    cursor: pointer;
  }
  /* ─── Une demande de Merlin : impossible à manquer ─── */
  .demande {
    margin: 0.4rem 0 0.7rem;
    padding: 0.75rem 0.9rem 0.8rem;
    border: 1px solid color-mix(in srgb, var(--or) 60%, var(--bord-fort));
    border-radius: 12px;
    background: color-mix(in srgb, var(--or-doux) 55%, var(--surface));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--or) 14%, transparent), var(--ombre);
    animation: appel 2.2s ease-in-out 3;
  }
  .demande.envoi {
    opacity: 0.7;
    animation: none;
  }
  @keyframes appel {
    50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--or) 22%, transparent), var(--ombre); }
  }
  .titre-demande {
    margin: 0 0 0.35rem;
    font-weight: 650;
  }
  .pourquoi {
    margin: 0 0 0.3rem;
    color: var(--encre-2);
    font-size: 0.9rem;
  }
  .choix {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.6rem;
  }
  .libre {
    display: flex;
    gap: 0.4rem;
    margin-top: 0.55rem;
  }
  .alerte-tour {
    margin: 0.2rem 0 0.5rem;
    padding: 0.45rem 0.7rem;
    border-left: 3px solid var(--danger);
    background: var(--danger-doux);
    color: var(--danger);
    border-radius: 0 var(--r-petit) var(--r-petit) 0;
    font-size: 0.9rem;
  }
</style>
