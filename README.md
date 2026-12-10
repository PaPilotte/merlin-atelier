# L'Atelier de Merlin

L'interface web de Merlin, ton mentor Hermes. Elle sert à **voir** le grimoire, **parler** à Merlin avec des
outils faits pour la méthode (champ de pensée, QCM cliquables, simulations à côté du chat),
**déposer** tes feuilles, PDF et code, et **lire ou corriger** tout ce que Merlin sait de toi.

Le principe du profil reste intact : **la vérité, ce sont les fichiers Markdown**. L'Atelier lit et écrit
directement `~/grimoire` et le profil Hermes. Son SQLite n'est qu'un index (recherche, historique
d'affichage du chat) : tu peux l'effacer sans rien perdre d'essentiel. Obsidian, `git` et `grep`
continuent de marcher.

## Architecture

```
  Navigateur (laptop, téléphone : installable comme une app)
        │  HTTPS
        ▼
  Cloudflare Access ── bloque tout visiteur non autorisé (connexion courriel/Google)
        │
  Tunnel Cloudflare ── merlin.ton-domaine → 127.0.0.1:8660
        │
        ▼
  ┌──────────────────────── serveur Ubuntu (utilisateur pat) ─────────────────────────┐
  │                                                                                     │
  │  merlin-atelier (Node, systemd --user)                                              │
  │   ├─ :8660  application web (SvelteKit) ── re-vérifie le jeton Access (JWT)         │
  │   │          ├─ lit/écrit ~/grimoire (écriture atomique, détection de conflit, git) │
  │   │          ├─ lit/écrit $HERMES_HOME/{SOUL.md, memories/, skills/}                │
  │   │          ├─ surveille les fichiers → l'écran se met à jour quand Merlin écrit   │
  │   │          └─ Salle d'étude ──HTTP──► passerelle Hermes :8642 (/v1/responses)     │
  │   └─ :8661  pont interne (127.0.0.1 seulement, jeton partagé)  ◄──┐                 │
  │                                                                   │                 │
  │  Hermes, profil merlin (passerelle 24/7)                          │                 │
  │   ├─ API compatible OpenAI :8642 (127.0.0.1)                      │                 │
  │   ├─ MCP moodle   (lecture seule)                                 │                 │
  │   └─ MCP atelier  (dist/atelier-mcp.js, lancé par Hermes) ────────┘                 │
  │        mcp_atelier_simulation_creer, _afficher, _qcm, _progression, _depots,        │
  │        _depot_lire, _notifier, _etat_grimoire, _carte_savoir, _composants           │
  └─────────────────────────────────────────────────────────────────────────────────────┘
```

Deux sens de communication :
- **Toi → Merlin** : la Salle d'étude envoie ton message à la passerelle Hermes. Chaque séance de l'Atelier
  est une conversation Hermes nommée (`atelier-<id>`), donc une vraie session, avec ses outils, sa mémoire
  et ses skills. Le tour s'exécute côté serveur : si ton téléphone se verrouille, la réponse est quand même
  reçue et enregistrée.
- **Merlin → l'écran** : le serveur MCP `atelier` donne à Merlin des « mains » dans l'interface. Il peut
  afficher une simulation ou une notion à côté du chat, poser un QCM cliquable, faire avancer la barre 📍, lire
  ce que tu as déposé, ou laisser un message dans la boîte.

## Ce qu'il y a dedans

**Tableau** : les notions à forger aujourd'hui (et en retard), les forges des 14 prochains jours, la
répartition neuve/fragile/solide/maîtrisée par cours, les pièges récents, les séances à reprendre, la boîte de
Merlin (message du matin, revue du dimanche) et le **soin du grimoire**. Ce dernier signale les liens
« Découle de / Mène à » non réciproques, les dates illisibles, les notions de plus de 15 lignes et les notions
absentes de la carte.

**Grimoire**
- **Carte du royaume** (refonte v0.11) : un graphe **par domaine** (un cours, une quête libre), jamais mélangés.
  Le domaine est un arbre à trois niveaux : **régions → thèmes → notions**. Au départ, on ne voit que de grands
  médaillons (leur anneau dit où tu en es) ; **zoomer ou cliquer** en ouvre un et montre ce qu'il contient, dans
  un territoire coloré, et on peut refermer. Les fondations sont en haut, leurs conséquences en bas. Trois sortes
  de liens, qui ne se ressemblent pas : *flèche pleine* = « sert à fonder » ; *losange ⊕* = ces notions n'agissent
  qu'ensemble ; *pointillés ≠* = à ne pas confondre (tirés de tes vraies erreurs). Entre deux médaillons fermés,
  les raisonnements se fondent en un trait épais compté (×3). Survol ou clic sur une notion : son amont (or) et
  son aval (rouge) s'allument, le reste s'estompe. Panneau : l'énoncé, **les pièges déjà vus**, ce qu'il ne faut
  pas confondre, ce dont elle découle, ce qu'à consolider d'abord, ce qu'elle fonde. Simulation physique
  (d3-force) sur les seuls éléments visibles ; dessin sur canvas, uniquement quand quelque chose bouge.
  Filtres : à forger, fragiles et porteuses, pièges vus. **Aide-mémoire** : la même carte à plat (formule de
  chaque thème, notions dans l'ordre, pièges, paires à ne pas confondre), pour un exercice.
  Données : `theme:` et `nom:` dans l'en-tête d'une notion, `## Ne pas confondre avec`, et un fichier
  `domaines/<COURS>.yaml` (régions, thèmes, emblèmes, formule-clef, légende arthurienne). Une notion sans thème
  tombe dans « à ranger ». Voir `reports/refonte-grimoire.md`.
- **Page notion** : rendu propre, `[[liens]]` affichés avec le titre, édition Markdown (Ctrl+S), historique
  git et diff, état de forge, aperçu « si tu réussis → solide le 9 déc. », lignée, rétroliens, séances et
  simulations liées, boutons *Forger* et *Revoir* qui ouvrent une séance avec Merlin.
- **Notions** (filtres et tris), **Séances** (journal), **Sommaire** (`ACCUEIL.md`).

**Salle d'étude**
- **Le travail de Merlin en direct** : sa réflexion, chaque outil lancé (avec son résultat ou son échec), ses
  commentaires, et les problèmes (un tour qui ne donne plus signe de vie est signalé). Une fois le tour fini,
  ce déroulé se replie en une ligne : outils, demandes, modèle, jetons.
- **Approbations et questions** : quand Merlin veut lancer une commande sensible, ou te pose une question
  (`clarify`), une carte s'affiche dans le fil et tu réponds d'un geste (une fois, pour la séance, toujours,
  refuser). L'Atelier passe par le flux de session d'Hermes (`/api/sessions/{id}/chat/stream`) et surveille
  l'état du run : une demande en attente apparaît même si son événement s'est perdu.
- **Glisser une consigne** pendant que Merlin travaille, sans l'interrompre (`/steer`).
- **Commandes** (`/` dans la zone de saisie, ou le bouton « / ») : `/model`, `/reasoning`, `/status`
  (`/context`, `/usage`), `/title`, `/branch`, `/retry`, `/save`, `/stop`, `/steer`, `/approve`, `/deny`,
  `/quit`, `/skills`, `/toolsets`, `/version`, `/refine`, `/plan`, `/learn`, `/help`. Celles que l'API
  d'Hermes ne permet pas (`/compress`, `/undo`, `/personality`, `/yolo`, `/queue`…) sont listées avec la raison.
- **Copier, modifier, supprimer** un message (icônes sous chaque bulle). Hermes ne sait pas effacer un
  échange de sa mémoire : l'Atelier le retire du fil et une courte note prévient Merlin au message suivant.
- Le streaming de la réponse, avec les outils utilisés (Moodle, lecture, grimoire…) en puces repliables.
- Le **mode Épreuve** : lettre A–E, curseur de confiance, pensée brute. Le message part au format
  `B · 70% · pensée`, celui des skills.
- Les **QCM** apparaissent dans le fil, sous la question, en grandes options à toucher. Ceux de
  `mcp_atelier_qcm` sont rattachés au message (ils reviennent après un rechargement ou un téléphone
  verrouillé) ; ceux écrits dans le texte sont reconnus sous bien des formes (`A.`, `B)`, `(c)`, `**D.**`,
  `E —`…).
- Ce que Merlin **montre** (simulation, notion, pièce) laisse une **carte** dans son message : un toucher la
  rouvre. Sur ordinateur, le panneau s'ouvre à côté et s'élargit à la souris ; sur téléphone, il s'ouvre en
  plein écran (« ‹ Conversation » ou le geste retour pour revenir), sans couper la lecture pendant que Merlin écrit.
- **Lecture sans encombrement** : remonter dans la conversation (molette, doigt) replie la zone de saisie en
  une pastille « Répondre ↓ » ; revenir en bas la redéplie. Une séance s'ouvre toujours sur le dernier message.
- La **barre 📍** est lue dans les messages de Merlin.
- Les **pièces jointes** se glissent, se collent ou se photographient. Les photos sont envoyées au modèle
  (réduites, orientation corrigée), les PDF et le code par leur chemin et leur texte extrait.
- **Voix de Merlin** (100 % locale, sur le processeur, gratuite) : la **dictée** (bouton micro) et la
  **conversation vocale** (bouton ondes) : on parle, Merlin répond à voix haute phrase par phrase, et on
  peut lui couper la parole. Voir « La voix de Merlin » plus bas. Sans elle, la dictée retombe sur la
  reconnaissance du navigateur (fr-CA).
- Un **panneau latéral** affiche ce que Merlin montre. Les `[[notions]]` cliquées dans le chat s'y ouvrent aussi.
- Une séance = une session Hermes : *Nouvelle séance* à chaque sujet, pour que Merlin relise sa mémoire à jour.
  Les séances se cherchent (titre et contenu). **Effacer une séance l'efface aussi chez Hermes** (session et
  réponses stockées) ; si Hermes ne répond pas, rien n'est effacé. Les séances antérieures à la v0.3 ne
  connaissent pas leur session Hermes : seule leur copie dans l'Atelier est effacée.
- Les **maths en LaTeX** (`$…$`, `$$…$$`, matrices, `aligned`, `cases`…) sont rendues par KaTeX partout
  (chat, notions, panneau). Les QCM peuvent omettre la barre de confiance (`confiance: false`) ;
  ailleurs, elle s'ouvre d'office dès que Merlin pose une question, vide tant que tu ne l'as pas réglée.
- **Carte du savoir** (`mcp_atelier_carte_savoir`) : avant un sujet, Merlin voit les notions voisines, les
  inférences qui les relient, les séances où elles ont été vues et ton *bord* de compréhension.

**Simulations** : 7 composants intégrés et fiables, plus un mode HTML libre.

| Composant | Pour |
|---|---|
| `transformation-2d` | MTH1008 : glisser î/ĵ, aire = \|det\|, droites propres, *prédis puis révèle* |
| `fonction` | courbes à curseurs (sigmoïde, lois, signaux), lecture au survol |
| `circuit-logique` | INF1500 : entrées à basculer, table de vérité **à remplir puis vérifier**, Karnaugh, test d'équivalence de ta forme simplifiée |
| `neurone-lif` | neuro : intègre-et-tire, rhéobase, courbe f–I, courant I(t) arbitraire, bruit |
| `hopfield` | mémoire associative : Hebb, énergie qui descend, recouvrements, dessin |
| `systeme-dynamique` | portrait de phase, isoclines, points fixes classés par les valeurs propres de la jacobienne |
| `trace-code` | INF1007 : exécution pas à pas, **prédiction** des variables avant de révéler |

Les expressions (`a*sin(b*x)`, `A·B + C'`) passent par un analyseur maison, jamais par `eval`. Le HTML
libre de Merlin tourne dans un iframe `sandbox` d'origine opaque, avec une CSP sans réseau. Chaque
simulation est un fichier JSON dans `~/grimoire/simulations/`, lié aux notions qu'il illustre.

**Dépôt** : photos (HEIC converti, EXIF appliqué), PDF (texte extrait par page, cherchable), code. Tout va
dans `~/grimoire/depot/AAAA-MM/` (exclu de git), avec une note pour Merlin et un indicateur « pas encore vu
par Merlin ».

**Mémoire** : `apprenti.md`, `ajustements.md`, `SOUL.md`, `MEMORY.md`, `USER.md`, avec une jauge de
caractères selon les limites Hermes. Une copie de chaque ancienne version est gardée.
**Skills** : les skills du profil, éditables, et les « Idées pour mes skills » que Merlin note.

**Partout** : recherche plein texte `Ctrl K` (notions, séances, PDF déposés, fichiers), mises à jour en
direct quand Merlin écrit, thème « chandelle » (sombre) ou « parchemin » (clair), interface mobile avec onglets du bas, feuilles qu'on glisse pour fermer et geste « retour » qui referme panneaux et tiroirs, installable comme une app.

## Installation (≈ 20 minutes)

Prérequis : Node **22.9+**, git, openssl, le profil Hermes `merlin` qui fonctionne déjà, et ton tunnel
Cloudflare.

```bash
git clone <ce dépôt> ~/merlin-atelier    # ou scp -r merlin-atelier pat@serveur:~/
```

```bash
cd ~/merlin-atelier && ./install.sh
```

Le script installe, construit, crée `.env` (avec des secrets aléatoires), démarre le service
`systemd --user` et copie le skill `merlin-atelier` dans le profil. Il **ne touche pas** à ta configuration
Hermes : il affiche les trois ajouts à faire.

1. **API Hermes** : dans `$HERMES_HOME/.env`, ajoute `API_SERVER_ENABLED=true` et
   `API_SERVER_KEY=<HERMES_API_KEY de .env>` (voir `deploy/hermes.env`), puis `merlin gateway restart`.
2. **MCP atelier** : dans `$HERMES_HOME/config.yaml`, ajoute le bloc de `deploy/hermes-config.yaml`
   (chemin et jeton affichés par le script). Pour vérifier : `merlin mcp test atelier` doit lister 11 outils.
3. **Tunnel + Access**
   - Ajoute un nom d'hôte public → `http://127.0.0.1:8660` (voir `deploy/cloudflared-ingress.yml`).
   - Dans Zero Trust → *Access* → *Applications*, crée une application *Self-hosted* sur ce nom d'hôte, avec
     une politique *Allow* pour ton courriel.
   - Copie son **Application Audience (AUD) Tag** et ton domaine d'équipe (`xxx.cloudflareaccess.com`) dans
     `.env` (`CF_ACCESS_AUD`, `CF_ACCESS_TEAM_DOMAIN`). Mets aussi `ORIGIN=https://ton-nom-d-hote` et
     `ALLOWED_EMAILS=ton@courriel`.
   - Enfin : `systemctl --user restart merlin-atelier`.

Conseillé : `git init ~/grimoire` (l'Atelier commite tes modifications ; Merlin peut faire de même) et
`sudo loginctl enable-linger pat`.

### La voix de Merlin (conseillé)

Un petit serveur local (`voix/`) donne des oreilles et une voix à Merlin, sans GPU ni abonnement :

| | Modèle | Sur 4 cœurs | Mémoire |
|---|---|---|---|
| Oreilles | NVIDIA Canary 1B v2 (int8, via onnx-asr), français imposé | ~1 s par phrase dite (estimé) | ~2 Go (estimé) |
| Voix | Kyutai Pocket TTS, modèle français (secours : Piper) | premier son en ~0,2 s | ~1,5 Go |

```bash
~/merlin-atelier/voix/installer.sh      # ~5 min, ~3 Go de disque ; ajoute VOIX_URL à .env et relance l'Atelier
```

- **Dictée** (micro) : on parle, on touche « Terminer », le texte arrive — dans tous les navigateurs.
- **Conversation** (ondes) : on parle ; une pause d'environ 0,8 s passe la parole à Merlin, qui répond
  court, à l'oral, phrase par phrase. Parler par-dessus (ou toucher le cercle) l'interrompt. Le choix de la
  voix (Estelle, Marius, Jean…) est dans la barre de conversation. Écouteurs conseillés sur haut-parleur fort.
- Le serveur n'écoute que sur `127.0.0.1:8662` ; son API est compatible OpenAI (`/v1/audio/transcriptions`,
  `/v1/audio/speech`), donc **Hermes peut l'utiliser aussi** (messages vocaux Telegram) : voir `voix/README.md`.
- Journal : `journalctl --user -u merlin-voix -f` ; réglages : `voix/voix.env`.

Plan B sans le serveur vocal : `TRANSCRIPTION_COMMAND` (faster-whisper, `deploy/transcrire.py`) ou
`TRANSCRIPTION_URL` (toute API compatible OpenAI) dans `.env` — dictée seulement ; la conversation
utilise alors la voix du navigateur.

### Pastille du grimoire

La pastille rouge compte les notions **arrivées à échéance depuis ta dernière visite** : ouvrir le Grimoire ou
le Tableau l'éteint. Dans le Tableau (carte « À forger ») ou le menu « Plus » du téléphone, tu peux choisir
« toutes » (l'ancien comportement) ou « aucune ».

### Mise à jour

```bash
cd ~/merlin-atelier && git pull && ./install.sh
```

## Sécurité

- **Deux verrous** : Cloudflare Access en amont, et une vérification locale de la signature du jeton Access
  (émetteur, audience, expiration, liste de courriels) sur *chaque* requête. Sans `CF_ACCESS_AUD`, tout est
  refusé. `AUTH_MODE=none` n'est fait que pour le développement local.
- L'application n'écoute que sur `127.0.0.1`. Le pont MCP (`:8661`) et la passerelle Hermes (`:8642`) ne sont
  jamais exposés par le tunnel. Le pont exige un jeton de 32 octets comparé en temps constant.
- Toute écriture exige un en-tête `Origin` identique (anti-CSRF). La CSP stricte utilise un nonce par page.
- Le Markdown est rendu sans HTML brut ni liens `javascript:`. Les fichiers déposés sont servis avec
  `CSP: sandbox` (sauf les PDF) ou en `text/plain`.
- Accès aux fichiers par liste blanche : `.md` du grimoire, et seulement `SOUL.md`, `memories/*.md` et
  `skills/**/*.md` du profil. **Jamais** `.env`, `config.yaml` ni les jetons Google ou Moodle.
- Les écritures sont atomiques (fichier temporaire + renommage), et un conflit est détecté si Merlin a écrit
  entre-temps. Tu choisis alors quelle version garder.

## Développement

```bash
npm install
```

```bash
AUTH_MODE=none GRIMOIRE_DIR=$PWD/exemple/grimoire HERMES_HOME=$PWD/exemple/profil INTERNAL_TOKEN=dev-0123456789abcdef npm run dev
```

```bash
npm test && npm run check
```

`exemple/` contient un petit grimoire de démonstration (algèbre linéaire, logique, Hopfield) et un profil
de test.

```
src/lib/server/   grimoire (analyse, surveillance, index), hermes (pont de chat), depot, simulations,
                  memoire (profil), auth (Access), interne (pont MCP), git, db (index SQLite)
src/lib/sims/     les 7 composants de simulation
src/lib/shared/   types, catalogue des composants, analyseur d'expressions sûr
src/routes/       pages et API
mcp/              serveur MCP « atelier » (compilé dans dist/atelier-mcp.js)
hermes/skills/    le skill merlin-atelier pour le profil
deploy/           systemd, tunnel, extraits de configuration Hermes
```
