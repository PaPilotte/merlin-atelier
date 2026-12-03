<script lang="ts">
  import Markdown from './Markdown.svelte';
  import Icone from './Icone.svelte';
  import { lirePensee } from '#lib/markdown.ts';
  import type { Cible, MessageChat } from '#lib/shared/types.ts';

  let {
    m,
    titres,
    existants,
    enDirect = false,
    outilsDirect = [],
    commentaires = [],
    reflechit = false,
    onouvrir
  }: {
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
  const heure = $derived(m.cree ? new Date(m.cree).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' }) : '');
</script>

<div class="message {m.role}">
  {#if m.role === 'assistant'}<div class="avatar" aria-hidden="true"><img src="/favicon.svg" alt="" /></div>{/if}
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

    {#if outils.length || (enDirect && (reflechit || commentaires.length))}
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
    {#if heure && !enDirect}<span class="heure muet">{heure}</span>{/if}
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
  .avatar img {
    display: block;
    width: 32px;
    height: 32px;
    border-radius: 9px;
    box-shadow: 0 0 0 1px var(--bord-fort), 0 2px 12px color-mix(in srgb, var(--accent) 25%, transparent);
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
  .user .bulle {
    background: color-mix(in srgb, var(--accent-doux) 85%, var(--surface));
    border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent);
    color: var(--encre);
    padding: 0.55rem 0.9rem;
    border-radius: 16px 16px 4px 16px;
    max-width: 85%;
    box-shadow: var(--ombre);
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
  .heure {
    display: block;
    font-size: 0.7rem;
    margin-top: 0.2rem;
    text-align: right;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .message:hover .heure {
    opacity: 1;
  }
  /* Pas de survol au doigt : l'heure reste visible, discrètement. */
  @media (hover: none) {
    .heure {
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
</style>
