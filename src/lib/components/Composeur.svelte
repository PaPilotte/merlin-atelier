<script lang="ts">
  // Zone de saisie de la Salle d'étude.
  // Mode « épreuve » : le champ de pensée de la méthode (réponse · confiance % · pensée brute).
  import { onMount } from 'svelte';
  import Icone from './Icone.svelte';
  import { toast } from '#lib/client/direct.svelte.ts';
  import { creerDictee, type EtatDictee } from '#lib/client/dictee.ts';
  import type { Depot } from '#lib/shared/types.ts';

  let {
    enCours,
    qcm = null,
    confiance: avecConfiance = true,
    epreuve = $bindable(false),
    lettre = $bindable(''),
    dicteeServeur = false,
    onenvoyer,
    onstop,
    onconversation,
    onorienter,
    oncommandes,
    onvalidercommande
  }: {
    /** glisser une consigne à Merlin pendant qu'il travaille (/steer) */
    onorienter?: (texte: string) => Promise<boolean>;
    /** ouvre (filtre) ou ferme (null) le menu des commandes */
    oncommandes?: (filtre: string | null, bouton?: boolean) => void;
    /** Entrée sur « /commande » : exécute la première commande trouvée */
    onvalidercommande?: (saisie: string) => void;
    /** lance la conversation vocale (absent : bouton caché) */
    onconversation?: () => void;
    /** la transcription de la dictée est configurée sur le serveur */
    dicteeServeur?: boolean;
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
  let etatDictee = $state<EtatDictee>('inactif');
  const dictee = $derived(etatDictee !== 'inactif');
  let niveau = $state(0);
  let debutDictee = $state(0);
  let maintenant = $state(0);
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
  export function vider() {
    texte = '';
    queueMicrotask(ajuster);
  }
  async function glisser() {
    const t = texte.trim();
    if (!t || !onorienter) return;
    if (await onorienter(t)) vider();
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
    if (etatDictee === 'transcription') return toast('Dictée', 'Un instant : la transcription arrive.', 'info');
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
    if (e.key === 'Escape' && texte.startsWith('/')) return oncommandes?.(null);
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && /^\/[^\s]*( .*)?$/.test(texte) && onvalidercommande) {
      e.preventDefault();
      return onvalidercommande(texte);
    }
    if (e.key === 'Enter' && !e.shiftKey && !tactile && !e.isComposing) {
      e.preventDefault();
      if (enCours && texte.trim() && onorienter) glisser();
      else envoyer();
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

  // Dictée : voir #lib/client/dictee.ts.
  // Navigateur : le texte arrive en direct et REMPLACE ce qui suit le texte d'avant la dictée.
  // Serveur : le texte transcrit est AJOUTÉ à la fin, quand on touche « Terminer ».
  let baseDictee = '';
  let dernierDicte = ''; // valeur du champ écrite par la dictée : une autre valeur = Pat a tapé
  const ajouterTexte = (a: string, b: string) => (a.trim() && b ? a.replace(/\s*$/, ' ') + b : a + b);
  // svelte-ignore state_referenced_locally (le moteur est choisi une fois, au montage)
  const moteur = creerDictee({
      serveur: dicteeServeur,
      surTexte: (t) => {
        texte = moteur.enDirect ? baseDictee + t : ajouterTexte(texte, t);
        dernierDicte = texte;
        queueMicrotask(ajuster);
      },
      surEtat: (e) => {
        etatDictee = e;
        if (e === 'ecoute') debutDictee = maintenant = Date.now();
      },
      surErreur: (m) => toast('Dictée', m, 'alerte'),
      surNiveau: (n) => (niveau = n)
    });
  let avantDictee = '';
  /** « Annuler » : on oublie ce qui a été dicté */
  function annulerDictee() {
    moteur.annuler();
    texte = avantDictee;
    queueMicrotask(ajuster);
  }
  function basculerDictee() {
    if (etatDictee === 'transcription') return;
    if (dictee) return moteur.arreter();
    avantDictee = texte;
    baseDictee = texte.trim() ? texte.replace(/\s*$/, ' ') : '';
    dernierDicte = texte;
    moteur.demarrer();
  }
  // Minuteur affiché pendant l'écoute
  $effect(() => {
    if (etatDictee !== 'ecoute') return;
    const t = setInterval(() => (maintenant = Date.now()), 250);
    return () => clearInterval(t);
  });
  const duree = $derived.by(() => {
    const s = Math.max(0, Math.floor((maintenant - debutDictee) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  onMount(() => {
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
  {#if epreuve && !texte.startsWith('/')}
    <div class="pensee">
      {#if qcm}
        <span class="choisie" class:attend={!lettre}>
          {#if lettre}Réponse <strong>{lettre}</strong> <button class="retirer" onclick={() => (lettre = '')} aria-label="Retirer la réponse">×</button>{:else}Touche une réponse du QCM{/if}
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

  {#if dictee}
    <div class="bandeau-dictee" class:transcrit={etatDictee === 'transcription'} role="status">
      {#if etatDictee === 'transcription'}
        <span class="sablier" aria-hidden="true"></span> Transcription…
      {:else}
        <span class="onde" aria-hidden="true">
          {#each [0.55, 0.85, 1, 0.75, 0.5] as k}<i style="transform: scaleY({moteur.enDirect ? 0.35 + 0.65 * k : Math.max(0.18, Math.min(1, niveau * 1.6 * k))})" class:anime={moteur.enDirect}></i>{/each}
        </span>
        <span class="mono">{duree}</span>
        <span class="muet ecoute">Je t’écoute…</span>
        <span class="espace"></span>
        <button class="bouton discret petit" onclick={annulerDictee}>Annuler</button>
        <button class="bouton principal petit" onclick={() => moteur.arreter()}>Terminer</button>
      {/if}
    </div>
  {/if}

  <div class="saisie">
    <textarea
      bind:this={zone}
      bind:value={texte}
      oninput={() => {
        // On tape au clavier pendant une dictée en direct : elle s'arrête en gardant le texte.
        // (Certains claviers de téléphone émettent un « input » sans rien changer : on compare la valeur.)
        if (dictee && moteur.enDirect && texte !== dernierDicte) moteur.annuler();
        ajuster();
        // « / » en début de champ : le menu des commandes, filtré par ce qui suit
        if (oncommandes) oncommandes(/^\/\S*$/.test(texte) ? texte.slice(1) : null);
      }}
      onkeydown={clavier}
      onpaste={coller}
      rows="1"
      placeholder={dictee ? (moteur.enDirect ? 'Je t’écoute…' : 'Parle : le texte arrivera quand tu toucheras « Terminer »…') : enCours && onorienter ? 'Glisse une consigne à Merlin pendant qu’il travaille…' : epreuve ? 'Ta pensée brute, en vrac (même incomplète)…' : tactile ? 'Écris à Merlin…' : 'Écris à Merlin… (glisse ou colle une photo de tes notes)'}
      enterkeyhint={tactile ? 'enter' : 'send'}
      aria-label="Message"
    ></textarea>
  </div>

  <div class="outils">
    {#if oncommandes}
      <button class="bouton discret petit commandes" onclick={() => oncommandes('', true)} title="Commandes (/) : modèle, contexte, séance…" aria-label="Commandes"><span aria-hidden="true">/</span></button>
    {/if}
    <button class="bouton discret petit" onclick={() => fichierInput.click()} title="Joindre une photo, un PDF, du code" aria-label="Joindre un fichier"><Icone nom="trombone" taille={19} /></button>
    <input bind:this={fichierInput} type="file" multiple hidden accept="image/*,.pdf,.py,.c,.h,.cpp,.hpp,.java,.js,.ts,.vhd,.vhdl,.v,.sv,.asm,.s,.txt,.md,.csv,.json,.ipynb,.kicad_sch" onchange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) televerser(f); (e.target as HTMLInputElement).value = ''; }} />
    <button class="bouton discret petit" class:rec={dictee} disabled={etatDictee === 'transcription'} onclick={basculerDictee} title={dictee ? 'Terminer la dictée' : 'Dicter'} aria-label={dictee ? 'Terminer la dictée' : 'Dicter'} aria-pressed={dictee}><Icone nom="micro" taille={19} /></button>
    {#if onconversation}
      <button class="bouton discret petit" disabled={dictee} onclick={onconversation} title="Parler avec Merlin à voix haute (conversation)" aria-label="Conversation vocale"><Icone nom="onde" taille={19} /></button>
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
      {#if onorienter && texte.trim()}
        <button class="bouton petit principal" onclick={glisser} title="Glisser cette consigne à Merlin sans l’interrompre (/steer)"><Icone nom="envoyer" taille={15} /> <span class="lib">Glisser</span></button>
      {/if}
      <button class="bouton petit arreter" onclick={onstop}><Icone nom="stop" taille={15} /> <span class="lib">Arrêter</span></button>
    {:else}
      <button class="bouton principal petit envoyer" disabled={!pret} onclick={envoyer} aria-label="Envoyer" title={tactile ? 'Envoyer' : 'Entrée pour envoyer · Maj+Entrée pour une nouvelle ligne'}><Icone nom="envoyer" taille={16} /> <span class="lib">Envoyer</span></button>
    {/if}
  </div>
</div>

<style>
  .commandes span {
    font-family: var(--police-mono);
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1;
    width: 1.2rem;
    color: var(--accent-encre);
  }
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
  .retirer {
    border: none;
    background: none;
    color: var(--encre-3);
    cursor: pointer;
    font-size: 1.1rem;
    padding: 0 0.3rem;
  }
  .bandeau-dictee {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.3rem 0.35rem 0.45rem;
    margin-bottom: 0.3rem;
    border-bottom: 1px dashed var(--bord-fort);
    font-size: 0.92rem;
    animation: apparait 0.15s ease-out;
  }
  .bandeau-dictee.transcrit {
    color: var(--encre-2);
    font-style: italic;
  }
  .onde {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 1.3rem;
  }
  .onde i {
    display: block;
    width: 3px;
    height: 100%;
    border-radius: 2px;
    background: var(--danger);
    transition: transform 0.08s linear;
  }
  .onde i.anime {
    animation: onde 0.9s ease-in-out infinite alternate;
  }
  .onde i:nth-child(2) { animation-delay: 0.15s; }
  .onde i:nth-child(3) { animation-delay: 0.3s; }
  .onde i:nth-child(4) { animation-delay: 0.45s; }
  .onde i:nth-child(5) { animation-delay: 0.6s; }
  @keyframes onde {
    from { scale: 1 0.4; }
    to { scale: 1 1; }
  }
  .ecoute {
    font-style: italic;
  }
  .sablier {
    width: 0.9rem;
    height: 0.9rem;
    border: 2px solid var(--accent);
    border-right-color: transparent;
    border-radius: 50%;
    animation: tourne 0.8s linear infinite;
  }
  @keyframes tourne {
    to { transform: rotate(360deg); }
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
    /* La consigne est déjà sous le QCM, dans le fil : on gagne une ligne. */
    .choisie.attend {
      display: none;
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
