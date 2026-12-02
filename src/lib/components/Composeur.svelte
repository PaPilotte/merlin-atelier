<script lang="ts">
  // Zone de saisie de la Salle d'étude.
  // Mode « épreuve » : le champ de pensée de la méthode (réponse · confiance % · pensée brute).
  import { onMount } from 'svelte';
  import Icone from './Icone.svelte';
  import { toast } from '#lib/client/direct.svelte.ts';
  import { creerDictee } from '#lib/client/dictee.ts';
  import type { Depot } from '#lib/shared/types.ts';

  let {
    enCours,
    qcm = null,
    confiance: avecConfiance = true,
    epreuve = $bindable(false),
    lettre = $bindable(''),
    onenvoyer,
    onstop
  }: {
    enCours: boolean;
    qcm?: { lettre: string; texte: string }[] | null;
    /** barre de confiance affichée (Merlin peut l'omettre pour un QCM) */
    confiance?: boolean;
    epreuve?: boolean;
    lettre?: string;
    onenvoyer: (texte: string, pieces: string[]) => Promise<boolean>;
    onstop: () => void;
  } = $props();

  let texte = $state('');
  // Vide tant que Pat ne l'a pas réglée : on n'envoie jamais une confiance qu'il n'a pas donnée.
  let confiance = $state<number | null>(null);
  let pieces = $state<{ id: string; nom: string; genre: string }[]>([]);
  let televersement = $state(0);
  let zone: HTMLTextAreaElement;
  let fichierInput: HTMLInputElement;
  let survolDepot = $state(false);
  let dictee = $state(false);
  let dicteeDispo = $state(false);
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
  /** Un brouillon attend (texte ou pièce jointe) : le bouton replié le signale */
  export function brouillon() {
    return !!texte.trim() || pieces.length > 0;
  }
  export function focus() {
    zone?.focus();
  }

  function ajuster() {
    if (!zone) return;
    zone.style.height = 'auto';
    const max = window.innerWidth <= 860 ? Math.max(120, window.innerHeight * 0.3) : 280;
    zone.style.height = Math.min(zone.scrollHeight, max) + 'px';
  }

  const pret = $derived(!enCours && televersement === 0 && (texte.trim() || pieces.length || (epreuve && (lettre || confiance != null))));

  // Formats des skills : « B · 70% · pensée », « pensée · 70% », et sans confiance « B · pensée ».
  function composer(): string {
    const t = texte.trim();
    if (!epreuve) return t;
    const c = avecConfiance && confiance != null ? `${confiance}%` : '';
    if (lettre) return [lettre, c, t].filter(Boolean).join(' · ');
    return c && t ? `${t} · ${c}` : t || c;
  }

  async function envoyer() {
    if (!pret) return;
    if (dictee) moteur.annuler(); // un résultat en retard ne doit pas réécrire le champ après l'envoi
    const ok = await onenvoyer(composer(), pieces.map((p) => p.id));
    if (ok) {
      texte = '';
      pieces = [];
      lettre = '';
      confiance = null;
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

  // Dictée : voir #lib/client/dictee.ts (sessions relancées, sans doublons).
  let baseDictee = '';
  const moteur = creerDictee({
    continu: !(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches),
    surTexte: (t) => {
      texte = baseDictee + t;
      ajuster();
    },
    surFin: () => (dictee = false),
    surErreur: (m) => toast('Dictée', m, 'alerte')
  });
  function basculerDictee() {
    if (dictee) return moteur.arreter();
    baseDictee = texte.trim() ? texte.replace(/\s*$/, ' ') : '';
    dictee = true;
    moteur.demarrer();
  }

  onMount(() => {
    dicteeDispo = moteur.disponible;
    tactile = matchMedia('(pointer: coarse)').matches;
    return () => moteur.annuler();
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
      {#if qcm}
        <span class="choisie" class:attend={!lettre}>
          {#if lettre}Réponse <strong>{lettre}</strong>{:else}Choisis une réponse ci-dessus{/if}
        </span>
      {:else}
        <div class="reponse" role="radiogroup" aria-label="Réponse">
          {#each lettres as l}
            <button class="lettre" class:on={lettre === l} role="radio" aria-checked={lettre === l} onclick={() => (lettre = lettre === l ? '' : l)}>{l}</button>
          {/each}
        </div>
      {/if}
      {#if avecConfiance}
      <label class="confiance" class:a-regler={confiance == null}>
        <span>{confiance == null ? 'Ta confiance ?' : 'Confiance'}</span>
        <input
          type="range"
          min="0"
          max="100"
          step="10"
          value={confiance ?? 50}
          oninput={(e) => (confiance = Number((e.target as HTMLInputElement).value))}
          onpointerdown={(e) => confiance == null && (confiance = Number((e.target as HTMLInputElement).value))}
          aria-valuetext={confiance == null ? 'non indiquée' : `${confiance} %`}
        />
        <strong class="mono">{confiance == null ? '—' : `${confiance}%`}</strong>
      </label>
      {/if}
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
      oninput={() => {
        if (dictee) moteur.annuler(); // on tape au clavier : la dictée s'efface devant
        ajuster();
      }}
      onkeydown={clavier}
      onpaste={coller}
      rows="1"
      placeholder={dictee ? 'Je t’écoute… (touche le micro pour arrêter)' : epreuve ? 'Ta pensée brute, en vrac (même incomplète)…' : tactile ? 'Écris à Merlin…' : 'Écris à Merlin… (glisse ou colle une photo de tes notes)'}
      enterkeyhint={tactile ? 'enter' : 'send'}
      aria-label="Message"
    ></textarea>
  </div>

  <div class="outils">
    <button class="bouton discret petit" onclick={() => fichierInput.click()} title="Joindre une photo, un PDF, du code" aria-label="Joindre un fichier"><Icone nom="trombone" taille={19} /></button>
    <input bind:this={fichierInput} type="file" multiple hidden accept="image/*,.pdf,.py,.c,.h,.cpp,.hpp,.java,.js,.ts,.vhd,.vhdl,.v,.sv,.asm,.s,.txt,.md,.csv,.json,.ipynb,.kicad_sch" onchange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) televerser(f); (e.target as HTMLInputElement).value = ''; }} />
    {#if dicteeDispo}
      <button class="bouton discret petit" class:rec={dictee} onclick={basculerDictee} title={dictee ? 'Arrêter la dictée' : 'Dicter'} aria-label={dictee ? 'Arrêter la dictée' : 'Dicter'} aria-pressed={dictee}><Icone nom="micro" taille={19} /></button>
    {/if}
    <button
      class="bouton discret petit"
      disabled={enCours}
      onclick={() => onenvoyer('Montre-moi ça en simulation : crée une simulation interactive de ce qu’on est en train de voir, avec nos valeurs, et fais-moi prédire avant de manipuler.', [])}
      title="Demander à Merlin une simulation de ce qu’on voit"
      aria-label="Demander une simulation"><Icone nom="simulation" taille={19} /></button>
    <button class="bouton petit" class:epreuve-on={epreuve} onclick={() => (epreuve = !epreuve)} aria-pressed={epreuve} title="Répondre à une épreuve : réponse · confiance · pensée">
      <Icone nom="eclair" taille={15} /> Épreuve
    </button>
    <span class="espace"></span>
    {#if enCours}
      <button class="bouton petit arreter" onclick={onstop}><Icone nom="stop" taille={15} /> <span class="lib">Arrêter</span></button>
    {:else}
      <button class="bouton principal petit envoyer" disabled={!pret} onclick={envoyer} aria-label="Envoyer" title={tactile ? 'Envoyer' : 'Entrée pour envoyer · Maj+Entrée pour une nouvelle ligne'}><Icone nom="envoyer" taille={16} /> <span class="lib">Envoyer</span></button>
    {/if}
  </div>
</div>

<style>
  .composeur {
    border: 1px solid var(--bord-fort);
    border-radius: 16px;
    background: var(--surface);
    box-shadow: inset 0 1px 0 var(--liseré), var(--ombre);
    padding: 0.5rem 0.6rem 0.45rem;
    transition: border-color 0.2s, box-shadow 0.2s;
  }
  .composeur:focus-within {
    border-color: color-mix(in srgb, var(--accent) 70%, var(--bord-fort));
    box-shadow: inset 0 1px 0 var(--liseré), 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent), 0 4px 24px color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .composeur.survol {
    border-style: dashed;
    border-color: var(--accent);
    background: var(--accent-doux);
  }
  .pensee {
    display: flex;
    align-items: center;
    gap: 0.6rem 1rem;
    flex-wrap: wrap;
    padding: 0.15rem 0.2rem 0.5rem;
    border-bottom: 1px dashed var(--bord-fort);
    margin-bottom: 0.4rem;
  }
  .reponse {
    display: flex;
    gap: 0.3rem;
  }
  .lettre {
    width: 2.3rem;
    height: 2.3rem;
    border-radius: 8px;
    border: 1px solid var(--bord-fort);
    background: var(--surface-2);
    font-family: var(--police-titre);
    font-size: 1.15rem;
    cursor: pointer;
  }
  .lettre.on {
    background: var(--accent);
    color: var(--sur-accent);
    border-color: var(--accent);
    box-shadow: 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent);
  }
  .choisie {
    font-size: 0.92rem;
    color: var(--encre-2);
  }
  .choisie strong {
    display: inline-grid;
    place-items: center;
    width: 1.8rem;
    height: 1.8rem;
    margin-left: 0.2rem;
    border-radius: 7px;
    background: var(--accent);
    color: var(--sur-accent);
    font-family: var(--police-titre);
    font-weight: 400;
    font-size: 1.1rem;
  }
  .choisie.attend {
    font-style: italic;
    color: var(--encre-3);
  }
  .confiance {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex: 1;
    min-width: 200px;
    font-size: 0.9rem;
    color: var(--encre-2);
  }
  .confiance input {
    flex: 1;
    min-width: 0;
  }
  /* Pas encore réglée : la question est mise en valeur, le curseur grisé */
  .confiance.a-regler span {
    color: var(--accent-encre);
    font-weight: 600;
    font-style: italic;
  }
  .confiance.a-regler input {
    filter: grayscale(1);
    opacity: 0.55;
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
    font-size: 0.85rem;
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
    font-size: 1.1rem;
    color: var(--encre-3);
    padding: 0 0.3rem;
    min-width: 1.6rem;
    min-height: 1.6rem;
  }
  textarea {
    display: block;
    width: 100%;
    border: none;
    background: transparent;
    resize: none;
    outline: none;
    font-size: 1.05rem;
    line-height: 1.5;
    padding: 0.3rem 0.35rem;
    max-height: 280px;
  }
  .outils {
    display: flex;
    align-items: center;
    gap: 0.2rem;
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
  @media (max-width: 860px) {
    .composeur {
      padding: 0.35rem 0.45rem 0.35rem;
      border-radius: 14px;
    }
    textarea {
      max-height: 30vh;
      max-height: 30dvh;
    }
    .pensee {
      gap: 0.4rem 0.8rem;
      padding-bottom: 0.4rem;
    }
    .lettre {
      width: 2.5rem;
      height: 2.5rem;
    }
    .confiance {
      min-width: 0;
      flex-basis: 100%;
    }
    .reponse + .confiance {
      flex-basis: auto;
      min-width: 12rem;
    }
    /* Bouton d'envoi rond, à portée de pouce */
    .envoyer .lib,
    .arreter .lib {
      display: none;
    }
    .envoyer,
    .arreter {
      width: 2.6rem;
      height: 2.6rem;
      border-radius: 50%;
      padding: 0;
      justify-content: center;
    }
  }
</style>
