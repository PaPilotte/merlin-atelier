<script lang="ts">
  // Zone de saisie de la Salle d'étude.
  // Mode « épreuve » : le champ de pensée de la méthode (réponse · confiance % · pensée brute).
  import { onMount } from 'svelte';
  import Icone from './Icone.svelte';
  import { toast } from '#lib/client/direct.svelte.ts';
  import type { Depot } from '#lib/shared/types.ts';

  let {
    enCours,
    qcm = null,
    epreuve = $bindable(false),
    lettre = $bindable(''),
    onenvoyer,
    onstop
  }: {
    enCours: boolean;
    qcm?: { lettre: string; texte: string }[] | null;
    epreuve?: boolean;
    lettre?: string;
    onenvoyer: (texte: string, pieces: string[]) => Promise<boolean>;
    onstop: () => void;
  } = $props();

  let texte = $state('');
  let confiance = $state(60);
  let pieces = $state<{ id: string; nom: string; genre: string }[]>([]);
  let televersement = $state(0);
  let zone: HTMLTextAreaElement;
  let fichierInput: HTMLInputElement;
  let survolDepot = $state(false);
  let dictee = $state(false);
  let dicteeDispo = $state(false);
  let reco: any = null;
  let tactile = $state(false);

  export function remplir(t: string) {
    texte = t;
    queueMicrotask(() => {
      zone?.focus();
      ajuster();
    });
  }
  export function joindre(p: { id: string; nom: string; genre: string }) {
    if (!pieces.some((x) => x.id === p.id)) pieces = [...pieces, p];
  }
  export function focus() {
    zone?.focus();
  }

  function ajuster() {
    if (!zone) return;
    zone.style.height = 'auto';
    zone.style.height = Math.min(zone.scrollHeight, 280) + 'px';
  }

  const pret = $derived(!enCours && televersement === 0 && (texte.trim() || pieces.length || (epreuve && lettre)));

  function composer(): string {
    const t = texte.trim();
    if (!epreuve) return t;
    if (lettre) return `${lettre} · ${confiance}% · ${t}`.replace(/ · $/, '');
    return `${t} · ${confiance}%`;
  }

  async function envoyer() {
    if (!pret) return;
    const ok = await onenvoyer(composer(), pieces.map((p) => p.id));
    if (ok) {
      texte = '';
      pieces = [];
      lettre = '';
      queueMicrotask(ajuster);
    }
  }

  function clavier(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !tactile && !e.isComposing) {
      e.preventDefault();
      envoyer();
    }
  }

  async function televerser(fichiers: FileList | File[]) {
    const liste = [...fichiers];
    if (!liste.length) return;
    televersement += liste.length;
    for (const f of liste) {
      const fd = new FormData();
      fd.append('fichier', f, f.name || `collage-${Date.now()}.png`);
      try {
        const r = await fetch('/api/depot', { method: 'POST', body: fd });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message ?? r.statusText);
        const [d] = (await r.json()) as Depot[];
        pieces = [...pieces, { id: d.id, nom: d.nom, genre: d.genre }];
      } catch (e) {
        toast('Téléversement échoué', `${f.name} : ${(e as Error).message}`, 'alerte');
      } finally {
        televersement--;
      }
    }
  }

  function coller(e: ClipboardEvent) {
    const f = [...(e.clipboardData?.files ?? [])];
    if (f.length) {
      e.preventDefault();
      televerser(f);
    }
  }

  function basculerDictee() {
    if (dictee) {
      reco?.stop();
      return;
    }
    const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!SR) return;
    reco = new SR();
    reco.lang = 'fr-CA';
    reco.continuous = true;
    reco.interimResults = true;
    const base = texte ? texte.replace(/\s*$/, ' ') : '';
    let final = '';
    reco.onresult = (ev: any) => {
      let provisoire = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) final += r[0].transcript;
        else provisoire += r[0].transcript;
      }
      texte = base + final + provisoire;
      ajuster();
    };
    reco.onend = () => (dictee = false);
    reco.onerror = (ev: any) => {
      dictee = false;
      if (ev.error !== 'no-speech' && ev.error !== 'aborted') toast('Dictée', `Erreur : ${ev.error}`, 'alerte');
    };
    reco.start();
    dictee = true;
  }

  onMount(() => {
    dicteeDispo = !!((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);
    tactile = matchMedia('(pointer: coarse)').matches;
    return () => reco?.abort?.();
  });

  const lettres = $derived(qcm?.map((o) => o.lettre) ?? ['A', 'B', 'C', 'D', 'E']);
</script>

<div
  class="composeur"
  class:survol={survolDepot}
  role="group"
  aria-label="Écrire à Merlin"
  ondragover={(e) => { e.preventDefault(); survolDepot = true; }}
  ondragleave={() => (survolDepot = false)}
  ondrop={(e) => { e.preventDefault(); survolDepot = false; if (e.dataTransfer?.files) televerser(e.dataTransfer.files); }}
>
  {#if epreuve}
    <div class="pensee">
      <div class="reponse" role="radiogroup" aria-label="Réponse">
        {#each lettres as l}
          <button class="lettre" class:on={lettre === l} role="radio" aria-checked={lettre === l} onclick={() => (lettre = lettre === l ? '' : l)}>{l}</button>
        {/each}
      </div>
      <label class="confiance">
        <span>Confiance</span>
        <input type="range" min="0" max="100" step="10" bind:value={confiance} style="--p:{confiance}%" />
        <strong class="mono">{confiance}%</strong>
      </label>
    </div>
  {/if}

  {#if pieces.length || televersement}
    <div class="pieces">
      {#each pieces as p (p.id)}
        <span class="piece">
          {#if p.genre === 'image'}<img src="/api/depot/{p.id}/mini?l=96" alt="" />{:else}<Icone nom={p.genre === 'code' ? 'code' : 'fichier'} taille={15} />{/if}
          <span>{p.nom}</span>
          <button onclick={() => (pieces = pieces.filter((x) => x.id !== p.id))} aria-label="Retirer {p.nom}">×</button>
        </span>
      {/each}
      {#if televersement}<span class="piece muet">Téléversement… ({televersement})</span>{/if}
    </div>
  {/if}

  <div class="saisie">
    <textarea
      bind:this={zone}
      bind:value={texte}
      oninput={ajuster}
      onkeydown={clavier}
      onpaste={coller}
      rows="1"
      placeholder={epreuve ? 'Ta pensée brute, en vrac (même incomplète)…' : 'Écris à Merlin… (glisse ou colle une photo de tes notes)'}
      aria-label="Message"
    ></textarea>
  </div>

  <div class="outils">
    <button class="bouton discret petit" onclick={() => fichierInput.click()} title="Joindre une photo, un PDF, du code"><Icone nom="trombone" taille={17} /></button>
    <input bind:this={fichierInput} type="file" multiple hidden accept="image/*,.pdf,.py,.c,.h,.cpp,.hpp,.java,.js,.ts,.vhd,.vhdl,.v,.sv,.asm,.s,.txt,.md,.csv,.json,.ipynb,.kicad_sch" onchange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) televerser(f); (e.target as HTMLInputElement).value = ''; }} />
    {#if dicteeDispo}
      <button class="bouton discret petit" class:rec={dictee} onclick={basculerDictee} title="Dicter (fr-CA)"><Icone nom="micro" taille={17} /></button>
    {/if}
    <button class="bouton petit" class:epreuve-on={epreuve} onclick={() => (epreuve = !epreuve)} title="Répondre à une épreuve : réponse · confiance · pensée">
      <Icone nom="eclair" taille={15} /> Épreuve
    </button>
    <span class="espace"></span>
    {#if enCours}
      <button class="bouton petit" onclick={onstop}><Icone nom="stop" taille={15} /> Arrêter</button>
    {:else}
      <button class="bouton principal petit" disabled={!pret} onclick={envoyer} title={tactile ? 'Envoyer' : 'Entrée pour envoyer · Maj+Entrée pour une nouvelle ligne'}><Icone nom="envoyer" taille={15} /> Envoyer</button>
    {/if}
  </div>
</div>

<style>
  .composeur {
    border: 1px solid var(--bord-fort);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: var(--ombre);
    padding: 0.5rem 0.6rem 0.4rem;
    transition: border-color 0.15s;
  }
  .composeur:focus-within {
    border-color: var(--accent);
  }
  .composeur.survol {
    border-style: dashed;
    border-color: var(--accent);
    background: var(--accent-doux);
  }
  .pensee {
    display: flex;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.2rem 0.2rem 0.5rem;
    border-bottom: 1px dashed var(--bord);
    margin-bottom: 0.4rem;
  }
  .reponse {
    display: flex;
    gap: 0.25rem;
  }
  .lettre {
    width: 2.1rem;
    height: 2.1rem;
    border-radius: 8px;
    border: 1px solid var(--bord-fort);
    background: var(--surface-2);
    font-weight: 700;
    cursor: pointer;
  }
  .lettre.on {
    background: var(--accent);
    color: var(--sur-accent);
    border-color: var(--accent);
  }
  .confiance {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex: 1;
    min-width: 220px;
    font-size: 0.85rem;
    color: var(--encre-2);
  }
  .confiance input {
    flex: 1;
    accent-color: var(--accent);
  }
  .confiance strong {
    width: 3rem;
    text-align: right;
    color: var(--encre);
  }
  .pieces {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
    padding: 0.1rem 0.1rem 0.4rem;
  }
  .piece {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.2rem 0.3rem 0.2rem 0.25rem;
    border: 1px solid var(--bord);
    border-radius: 8px;
    background: var(--surface-2);
    font-size: 0.82rem;
    max-width: 240px;
  }
  .piece img {
    width: 30px;
    height: 30px;
    object-fit: cover;
    border-radius: 5px;
  }
  .piece span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .piece button {
    border: none;
    background: none;
    cursor: pointer;
    font-size: 1rem;
    color: var(--encre-3);
    padding: 0 0.2rem;
  }
  textarea {
    width: 100%;
    border: none;
    background: transparent;
    resize: none;
    outline: none;
    font-size: 1rem;
    line-height: 1.5;
    padding: 0.3rem 0.3rem;
    max-height: 280px;
  }
  .outils {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .epreuve-on {
    background: var(--accent-doux);
    border-color: var(--accent);
    color: var(--accent-encre);
  }
  .rec {
    color: var(--danger);
    animation: pulse 1.2s infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.4;
    }
  }
</style>
