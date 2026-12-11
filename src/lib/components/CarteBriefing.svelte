<script lang="ts">
  // Le briefing audio du jour : Merlin l'écrit tôt le matin, l'Atelier le transforme en mp3 avec la voix de Pat.
  // On le charge en entier dès l'ouverture de la page (sur le wifi de la maison) : ensuite il se lit sans réseau,
  // et l'iPhone peut le piloter depuis l'écran verrouillé (MediaSession).
  import { onMount } from 'svelte';
  import Icone from './Icone.svelte';
  import Markdown from './Markdown.svelte';
  import { api } from '#lib/client/api.ts';
  import type { Briefing } from '#lib/shared/types.ts';

  let { briefings, voixServeur, voixInitiale }: { briefings: Briefing[]; voixServeur: boolean; voixInitiale: string } = $props();

  let choix = $state(0);
  const b = $derived(briefings[choix] ?? briefings[0]);
  let voix = $state(voixInitiale || 'javert');
  let voixListe = $state<{ id: string }[]>([]);
  let etat = $state<'prepare' | 'charge' | 'pret' | 'erreur'>('prepare');
  let message = $state('');
  let src = $state('');
  let audio = $state<HTMLAudioElement>();
  let lit = $state(false);
  let duree = $state(0);
  let temps = $state(0);
  let vitesse = $state(1);
  let transcription = $state(false);
  let generation = 0;
  let url = '';

  const jour = $derived(
    b?.date ? new Date(b.date + 'T12:00:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  );
  const mmss = (s: number) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
  const minutes = $derived(Math.max(1, Math.round((b?.mots ?? 0) / 150)));

  async function preparer() {
    if (!b || !voixServeur) return;
    const g = ++generation;
    etat = 'prepare';
    message = '';
    lit = false;
    audio?.pause();
    if (url) URL.revokeObjectURL(url);
    url = '';
    src = '';
    try {
      // 1. la synthèse (instantanée si l'audio existe déjà pour cette voix ; ≈ 1 min sinon)
      await api(`/api/briefing/${encodeURIComponent(b.slug)}/audio?voix=${encodeURIComponent(voix)}`, { method: 'POST' });
      if (g !== generation) return;
      // 2. le fichier entier, gardé en mémoire : plus de réseau nécessaire pour écouter
      etat = 'charge';
      const r = await fetch(`/api/briefing/${encodeURIComponent(b.slug)}/audio?voix=${encodeURIComponent(voix)}`);
      if (!r.ok) throw new Error(`Audio indisponible (${r.status})`);
      const blob = await r.blob();
      if (g !== generation) return;
      url = URL.createObjectURL(blob);
      src = url;
      etat = 'pret';
    } catch (e) {
      if (g !== generation) return;
      etat = 'erreur';
      message = (e as Error).message || 'Impossible de préparer l’audio.';
    }
  }

  onMount(() => {
    if (voixServeur) {
      api<{ voix: { id: string }[]; choisie: string }>('/api/voix/liste')
        .then((r) => {
          voixListe = r.voix;
          if (r.choisie) voix = r.choisie;
        })
        .catch(() => {})
        .finally(preparer);
    }
    return () => {
      generation++;
      if (url) URL.revokeObjectURL(url);
      navigator.mediaSession && (navigator.mediaSession.playbackState = 'none');
    };
  });

  // Quand on change de briefing dans la liste
  let dernier = '';
  $effect(() => {
    const s = b?.slug ?? '';
    if (dernier && s && s !== dernier && voixServeur) preparer();
    dernier = s;
  });

  async function changerVoix(v: string) {
    voix = v;
    // Mémorisée sur le serveur : la même voix reviendra sur tous les appareils, et pour les prochains briefings.
    try {
      await api('/api/reglages', { method: 'POST', json: { voix: v } });
    } catch {
      message = 'La voix change pour cette écoute, mais le choix n’a pas pu être mémorisé.';
    }
    preparer();
  }

  function basculer() {
    if (!audio || etat !== 'pret') return;
    if (audio.paused) void audio.play().catch((e) => (message = (e as Error).message));
    else audio.pause();
  }
  const saut = (d: number) => audio && (audio.currentTime = Math.max(0, Math.min(audio.duration || 0, audio.currentTime + d)));
  function changerVitesse() {
    const ordre = [1, 1.25, 1.5, 0.85];
    vitesse = ordre[(ordre.indexOf(vitesse) + 1) % ordre.length];
    if (audio) audio.playbackRate = vitesse;
  }

  // Écran verrouillé de l'iPhone : titre, lecture/pause, ±15 s
  $effect(() => {
    if (etat !== 'pret' || !('mediaSession' in navigator) || !b) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title: b.titre, artist: 'Merlin', album: 'Briefing du ' + (b.moment === 'soir' ? 'soir' : 'matin'), artwork: [{ src: '/icones/merlin-avatar.png', sizes: '512x512', type: 'image/png' }] });
    ms.setActionHandler('play', () => void audio?.play());
    ms.setActionHandler('pause', () => audio?.pause());
    ms.setActionHandler('seekbackward', () => saut(-15));
    ms.setActionHandler('seekforward', () => saut(15));
    ms.setActionHandler('seekto', (d) => {
      if (audio && d.seekTime != null) audio.currentTime = d.seekTime;
    });
  });
</script>

{#if b}
  <section class="carte briefing" aria-label="Briefing audio">
    <div class="ligne tete">
      <div>
        <p class="muet petit-texte sur-titre">
          Briefing du {b.moment === 'soir' ? 'soir' : 'matin'}{#if jour}&nbsp;· {jour}{/if}
          {#if b.essai}<span class="etiquette essai" title="Un briefing d'essai, écrit pour un jour simulé">essai</span>{/if}
        </p>
        <h2>{b.titre}</h2>
      </div>
      <span class="espace"></span>
      {#if briefings.length > 1}
        <select class="champ choix" bind:value={choix} aria-label="Autre briefing">
          {#each briefings as x, i}<option value={i}>{x.essai ? 'Essai · ' : ''}{x.date} · {x.moment}</option>{/each}
        </select>
      {/if}
    </div>

    {#if !voixServeur}
      <p class="muet">La voix de Merlin n'est pas installée sur le serveur : seul le texte est disponible.</p>
    {:else}
      <div class="lecteur">
        <button class="grand" onclick={basculer} disabled={etat !== 'pret'} aria-label={lit ? 'Pause' : 'Écouter le briefing'}>
          {#if etat === 'prepare' || etat === 'charge'}<span class="tourne"><Icone nom="sablier" taille={26} /></span>
          {:else if lit}<Icone nom="stop" taille={24} />
          {:else}<Icone nom="volume" taille={26} />{/if}
        </button>
        <div class="piste">
          <input type="range" min="0" max={duree || 1} step="0.1" value={temps} disabled={etat !== 'pret'} oninput={(e) => audio && (audio.currentTime = Number((e.target as HTMLInputElement).value))} aria-label="Position dans le briefing" />
          <div class="temps petit-texte muet">
            {#if etat === 'prepare'}Merlin met le texte en voix… environ une minute la première fois.
            {:else if etat === 'charge'}Téléchargement…
            {:else if etat === 'erreur'}{message}
            {:else}{mmss(temps)} / {mmss(duree)}{/if}
          </div>
        </div>
        <div class="boutons">
          <button class="bouton petit discret" onclick={() => saut(-15)} disabled={etat !== 'pret'} aria-label="Reculer de 15 secondes">−15 s</button>
          <button class="bouton petit discret" onclick={() => saut(15)} disabled={etat !== 'pret'} aria-label="Avancer de 15 secondes">+15 s</button>
          <button class="bouton petit discret" onclick={changerVitesse} disabled={etat !== 'pret'} aria-label="Vitesse de lecture">{vitesse} ×</button>
        </div>
      </div>
      <audio
        bind:this={audio}
        {src}
        preload="auto"
        onplay={() => (lit = true)}
        onpause={() => (lit = false)}
        onended={() => (lit = false)}
        ontimeupdate={() => (temps = audio?.currentTime ?? 0)}
        onloadedmetadata={() => {
          duree = audio?.duration ?? 0;
          if (audio) audio.playbackRate = vitesse;
        }}
      ></audio>
      <div class="pied-carte">
        {#if voixListe.length > 1}
          <label class="petit-texte muet">
            Voix
            <select class="champ voix" value={voix} onchange={(e) => changerVoix((e.target as HTMLSelectElement).value)} aria-label="Voix du briefing">
              {#each voixListe as v}<option value={v.id}>{v.id[0].toUpperCase() + v.id.slice(1)}</option>{/each}
            </select>
          </label>
        {/if}
        <span class="muet petit-texte">≈ {minutes} min · {b.mots} mots</span>
        {#if etat === 'pret'}
          <a class="petit-texte lien" href={src} download="briefing-{b.date}-{b.moment}.mp3">Enregistrer le fichier</a>
        {/if}
        <button class="lien petit-texte" onclick={() => (transcription = !transcription)} aria-expanded={transcription}>{transcription ? 'Masquer le texte' : 'Lire le texte'}</button>
      </div>
    {/if}

    {#if transcription || !voixServeur}
      <div class="texte"><Markdown source={b.texte} /></div>
      {#if b.sources}<p class="muet petit-texte">Sources : {b.sources}</p>{/if}
    {/if}
  </section>
{/if}

<style>
  .briefing {
    padding: 1rem 1.2rem;
    margin-bottom: 1rem;
    border-left: 4px solid var(--or);
  }
  .tete h2 {
    margin: 0.1rem 0 0;
    font-size: 1.15rem;
  }
  .sur-titre {
    margin: 0;
    letter-spacing: 0.04em;
  }
  .etiquette.essai {
    margin-left: 0.4rem;
    border-color: var(--f-fragile);
    color: var(--f-fragile);
  }
  .choix {
    max-width: 14rem;
    font-size: 0.82rem;
    padding: 0.25em 0.5em;
  }
  .lecteur {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    margin-top: 0.8rem;
    flex-wrap: wrap;
  }
  .grand {
    flex-shrink: 0;
    width: 3.6rem;
    height: 3.6rem;
    border-radius: 50%;
    border: 2px solid var(--or);
    background: var(--surface);
    color: var(--accent);
    display: grid;
    place-items: center;
    cursor: pointer;
    box-shadow: var(--ombre);
  }
  .grand:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .grand:not(:disabled):active {
    transform: scale(0.96);
  }
  .piste {
    flex: 1;
    min-width: 12rem;
  }
  .piste input {
    width: 100%;
    accent-color: var(--accent);
    height: 1.6rem;
  }
  .temps {
    margin-top: -0.1rem;
  }
  .boutons {
    display: flex;
    gap: 0.3rem;
  }
  .pied-carte {
    display: flex;
    gap: 1rem;
    align-items: center;
    flex-wrap: wrap;
    margin-top: 0.5rem;
  }
  .voix {
    padding: 0.15em 0.4em;
    margin-left: 0.3rem;
    font-size: 0.85rem;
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
  .texte {
    margin-top: 0.8rem;
    padding: 0.6rem 0.9rem;
    background: var(--surface-2);
    border-radius: var(--r-petit);
    max-height: 22rem;
    overflow-y: auto;
    line-height: 1.55;
  }
  .boutons :global(.bouton) {
    border: 1px solid var(--bord);
    background: var(--surface);
    min-height: 2.4rem;
    min-width: 3.6rem;
  }
  @media (max-width: 860px) {
    .lecteur {
      gap: 0.6rem;
    }
    .boutons {
      width: 100%;
      justify-content: space-between;
    }
    .boutons :global(.bouton) {
      flex: 1;
      padding: 0.55rem 0.4rem;
      min-height: 2.8rem;
    }
  }
</style>
