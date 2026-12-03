# Synthèse vocale (TTS) française gratuite sur CPU pour Merlin (état décembre 2026)

Contexte : serveur Ubuntu sur portable, CPU seulement, 16 Go de RAM, aucun service payant. Le but est une voix française naturelle, idéalement québécoise, diffusée phrase par phrase avec un délai court avant le premier son.

Limite de la collecte : huggingface.co et quelques blogues (yaps.ai, 5uck1ess.github.io/tts-bench) ne sont **pas joignables depuis cette session** (le DNS ne résout pas ces hôtes). Je n'ai donc pas pu lire les fiches de modèles HF (rhasspy/piper-voices, hexgrad/Kokoro-82M VOICES.md) ni les échantillons audio. Les données qui en dépendent sont signalées.

## 1. Piper (rhasspy/piper → OHF-Voice/piper1-gpl) : voix françaises, fr-CA, vitesse, licences

### Takeaway
Piper reste l'option la plus légère et la plus rapide sur CPU. Il propose cinq voix fr_FR (siwis, upmc, tom, mls, gilles), mais **aucune voix fr_CA**. La qualité est correcte mais robotique comparée aux modèles récents. C'est un bon filet de sécurité, pas la meilleure voix pour Merlin.

### Cited Findings
- Voix françaises de piper-voices : siwis, upmc, tom, mls (avec la variante mls_1840) et gilles, toutes sous fr/fr_FR. La voix tom et les voix mls ont été ajoutées par des commits ultérieurs. — [HF piper-voices fr_FR (arborescence)](https://huggingface.co/rhasspy/piper-voices/tree/0c9c5d340496a47205a799eb046aab69334a88e9/fr/fr_FR) ; [historique des commits fr](https://huggingface.co/rhasspy/piper-voices/commits/3475057b92be4689f5c41951c4eb91570a5f8268/fr) (vus seulement dans les résultats de recherche)
- Les étiquettes « low / medium / high » désignent la taille du modèle, pas la qualité. Medium et high sortent du 22,05 kHz. siwis-medium est une voix féminine entraînée sur la SIWIS French Speech Synthesis Database, sous licence CC BY 4.0. — [Trelis/piper-fr-fr-siwis-medium](https://huggingface.co/Trelis/piper-fr-fr-siwis-medium) (résumé de recherche)
- La liste officielle des langues de piper1-gpl ne contient que « Français, France (fr_FR) ». Aucune entrée fr_CA ni fr_BE. — [OHF-Voice/piper1-gpl docs/VOICES.md](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md)
- Licences : chaque voix a son propre MODEL_CARD avec ses conditions. Piper est « intended for personal use and text to speech research only », et le projet avertit que « some voices may have restrictive licenses ». — [piper1-gpl VOICES.md](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md)
- Le moteur piper1-gpl est sous GPL-3.0 (`pip install piper-tts`, API Python dans docs/API_PYTHON.md). Le dépôt est actif mais l'Open Home Foundation « is looking for maintainers for Piper! ». — [GitHub OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl)
- Il existe aussi un modèle Piper français communautaire, sous AGPL-3.0 et entraîné sur d'autres données. — [tjiho/French-tts-model-piper](https://github.com/tjiho/French-tts-model-piper)
- Vitesse, mesures de tiers : RTF d'environ 0,153 sur un Intel i7-1255U en CPU seul (voix persane, étude arXiv de déc. 2025 rapportée par un site tiers). Piper « RTF ≈ 0,2 » en général. — [localaimaster, best TTS without GPU](https://localaimaster.com/blog/best-tts-without-gpu) (source secondaire, papier original non vérifié)
- Banc tts-bench sur Mac : Piper (CPU) à « 32.14× warm RTF, 208 ms warm TTFA » (RTF exprimé comme un multiple de vitesse). — [tts-bench speed](https://5uck1ess.github.io/tts-bench/mac-default/speed.html) (titre vu en recherche, page non lisible)
- Picovoice mesure un délai premier-jeton→parole de 3 658 ms pour Piper. Son protocole est différent (texte diffusé en continu depuis un LLM, un seul cœur). — [Picovoice TTS benchmark](https://picovoice.ai/docs/benchmark/tts/)
- La CLI recharge le modèle à chaque appel. Pour un usage répété, il faut le serveur web ou l'API Python avec le modèle gardé en mémoire. — [résumé de recherche citant la doc Piper](https://aivideosensei.com/guides/piper-tts-offline-voice-guide)

### Inferences
- Avec un modèle chargé une fois, une phrase de 10 à 15 mots devrait prendre moins de 300 ms sur un portable moderne (RTF de 0,1 à 0,2). Piper est donc le moteur le plus réactif de la liste.
- Chaque voix est un petit modèle VITS de quelques dizaines de Mo, donc la RAM est négligeable (moins de 200 Mo estimés, non mesuré).
- Pas d'accent québécois possible sans entraîner une voix fine-tunée sur un corpus québécois, ce qu'on ne fait pas raisonnablement sur un CPU.

### Gaps
- Licences exactes de upmc, tom, gilles et mls : non vérifiées, car les MODEL_CARD sont sur huggingface.co, inaccessible ici. De mémoire (non vérifié), les voix MLS viennent de Multilingual LibriSpeech (CC BY 4.0) et upmc compte deux locuteurs (jessica, pierre). À contrôler.
- Aucune évaluation d'écoute comparative des voix françaises de Piper n'a été trouvée.

## 2. Kokoro-82M : voix française

### Takeaway
Kokoro gère le français (code `f`, voix unique `ff_siwis`) sous licence Apache. La voix française est cependant la plus faible du modèle : une seule voix féminine, entraînée sur peu de données, et jugée « très médiocre » par un francophone. Kokoro est rapide sur CPU, mais il n'apporte pas grand-chose de plus que Piper siwis pour le français.

### Cited Findings
- Le README liste « 'f' => French fr-fr ». espeak-ng est requis pour certaines langues non anglaises. Les poids sont « Apache-licensed ». — [hexgrad/kokoro README](https://github.com/hexgrad/kokoro/blob/main/README.md)
- `ff_siwis` est la voix française officielle (le français y est associé à ff_siwis). — [docs Kokoro (Algolia)](https://docsearch.algolia.com/mcp/docs/repo/hexgrad/kokoro) ; [kokoro.cpp-GGUF](https://huggingface.co/simonfxr/kokoro.cpp-GGUF)
- Un utilisateur francophone dit que « siwis » est la seule option française de Kokoro et la juge très médiocre (avis informel). — [itch.io post](https://itch.io/post/14803720)
- Vitesse CPU : le seul chiffre trouvé est un banc PyTorch CPU sur Mac avec af_heart (anglais), à environ 9,96× le temps réel. Les chiffres de Kokoro-FastAPI (35 à 100×) sont mesurés sur GPU. — [Kokoro-FastAPI](https://github.com/moses-root/Kokoro-FastAPI) ; [pykokoro](https://github.com/holgern/pykokoro)
- Des exports ONNX et GGUF (Q8) existent pour un déploiement CPU léger. — [onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) ; [kokoro.cpp-GGUF](https://huggingface.co/simonfxr/kokoro.cpp-GGUF)

### Inferences
- Comme ff_siwis provient du même corpus SIWIS que la voix Piper siwis, la différence de timbre sera faible. Kokoro peut avoir une prosodie un peu meilleure.

### Gaps
- La note officielle de ff_siwis dans VOICES.md n'a pas pu être vérifiée (huggingface.co bloqué). De mémoire, non vérifié : note « B- », moins de 11 h de données d'entraînement.
- Aucun banc kokoro-onnx en français sur CPU x86 n'a été trouvé.

## 3. Kyutai Pocket TTS (et famille Kyutai)

### Takeaway
Pocket TTS (Kyutai, environ 100M de paramètres, licence MIT) est en décembre 2026 **le candidat le plus intéressant pour Merlin**. Il est pensé pour le CPU, diffuse le son en continu (environ 200 ms avant le premier fragment), gère le français (modèle standard et variante « 24 couches », de meilleure qualité) et clone une voix à partir d'un WAV. C'est donc une voie réaliste vers un accent québécois en clonant un locuteur québécois. Attention : les voix intégrées sont anglophones, et parler français avec elles donne un fort accent anglais. Il faut cloner une voix francophone.

### Cited Findings
- Langues : anglais, français, allemand, portugais, italien, espagnol, néerlandais. Les modèles non anglais ont des variantes 24 couches, de meilleure qualité mais plus lentes (`--language <langue>_24l`). — [GitHub kyutai-labs/pocket-tts](https://github.com/kyutai-labs/pocket-tts)
- Vitesse : « ~6x real-time on a CPU of MacBook Air M4 » et environ 2,3 à 2,5× le temps réel sur une VM cloud x86 de 4 vCPU. Environ 200 ms pour le premier fragment audio. Streaming pris en charge. Utilise 2 cœurs CPU. — [GitHub pocket-tts](https://github.com/kyutai-labs/pocket-tts) ; [résumé de recherche](https://alphasignal.ai/repo/kyutai-s-pocket-tts-now-speaks-6-languages-faster-than-real-time-on-cpu)
- Licence MIT pour le code selon le README. Un blogue tiers indique CC BY 4.0 pour les poids, ce qui est à vérifier. — [GitHub pocket-tts](https://github.com/kyutai-labs/pocket-tts) ; [micdrop roundup](https://micdrop.dev/blog/top-open-source-text-to-speech-models)
- Clonage : `--voice fichier.wav`, nettoyage de l'échantillon recommandé. L'option `quantize=True` (int8 dynamique, CPU seulement, via torchao) accélère les modèles 24 couches. — [GitHub pocket-tts](https://github.com/kyutai-labs/pocket-tts)
- Chronologie : langues annoncées le 10 févr. 2026, sorties allemande et espagnole vers avril-mai 2026, code d'entraînement pour toute langue publié le 25 août 2026. Rapports techniques de janvier, septembre et octobre 2026. — [issue #118](https://github.com/kyutai-labs/pocket-tts/issues/118) ; [GitHub pocket-tts](https://github.com/kyutai-labs/pocket-tts)
- Qualité française : « strong English accent across all voices » avec les voix intégrées, toutes anglophones, jugé « unusable as is ». Un utilisateur dit que se cloner lui-même a bien retiré l'accent. Un mainteneur recommande de cloner une voix enregistrée dans la langue cible. — [issue #118](https://github.com/kyutai-labs/pocket-tts/issues/118)
- Une intégration tierce rapporte que french_24l « often stopped a long sentence at its first comma », sur CPU comme sur GPU. — [résumé de recherche, RoomKit / gladys](https://www.roomkit.live/docs/guides/pocket-tts/) (anecdotique, non confirmé dans le dépôt)
- Intégration Gladys sur mini-PC 4 cœurs en CPU seul (pocket-tts serve 3.3.0, modèle français) : environ 2 s pour 50 caractères, 8 s pour 300, 20 s pour 600. Environ 500 Mo de RAM. 27 voix intégrées (estelle, alba, marius…). Le clonage demande d'accepter les conditions du modèle sur Hugging Face (compte connecté). — [guim31/gladys-pocket-tts](https://github.com/guim31/gladys-pocket-tts)
- Sous Linux, `pip install pocket-tts` télécharge par défaut PyTorch CUDA. Il faut utiliser l'index PyTorch CPU. — [résumé de recherche, pocket-tts](https://github.com/kyutai-labs/pocket-tts)

### Inferences
- Les mesures Gladys (environ 2 s pour 50 caractères sur un mini-PC) sont des générations complètes non diffusées. En streaming, le premier son devrait arriver bien plus tôt (environ 200 ms selon Kyutai, 300 à 600 ms sur un portable x86, à mesurer).
- Pour Merlin : modèle français standard, voix clonée à partir de 10 à 30 s d'un locuteur québécois masculin grave dont on a le droit d'utiliser la voix, embedding pré-exporté (`export-voice`), streaming phrase par phrase. RAM d'environ 0,5 à 1 Go, compatible avec 16 Go à côté d'un LLM.
- Le bug de coupure à la première virgule, s'il existe, plaide pour un découpage par propositions et pour éviter french_24l ou le tester d'abord.

### Gaps
- Kyutai TTS 1.6B / DSM (fr/en) : pas vérifié dans cette session. De mémoire, il est pensé pour GPU et irréaliste sur CPU en temps réel.
- Aucun RTF mesuré pour le modèle français sur un CPU de portable x86 précis.

## 4. Autres TTS ouverts compatibles CPU avec du français (2025-2026)

### Takeaway
Parmi les modèles récents, **NeuTTS Air** (Apache 2.0, français, clonage en 3 s, GGUF pour CPU) est l'alternative sérieuse à Pocket TTS. Chatterbox est désormais « retired », Supertonic est archivé, XTTS-v2 est non commercial et lent sur CPU. Qwen3-TTS 1.7B clone bien l'accent québécois mais est lourd pour du temps réel sur CPU.

### Cited Findings
- **NeuTTS Air** : environ 360M de paramètres actifs, Apache 2.0. **NeuTTS Nano** : environ 120M, NeuTTS Open License 1.0, avec des variantes française, allemande et espagnole. Clonage avec « as little as 3 seconds of audio ». GGUF Q4/Q8 pour tous les modèles, le streaming exige le GGUF. Watermark Perth activé par défaut. — [GitHub neuphonic/neutts](https://github.com/neuphonic/neutts)
- Débit du LM NeuTTS sur CPU (hors codec) : Ryzen 9 HX 370 à 119 tok/s pour Air et 221 tok/s pour Nano ; iMac M4 à 111 et 195 tok/s. — [GitHub neuphonic/neutts](https://github.com/neuphonic/neutts)
- La licence de NeuTTS Nano limite l'usage commercial aux entreprises de moins de 5 M$ US de revenus annuels. — [cekura roundup](https://www.cekura.ai/blogs/open-source-tts) (source secondaire)
- **Chatterbox** : en août 2026, Resemble le décrit comme « retired research », archivé, sans support. Multilingual V3 est sous MIT (23+ langues) mais peu adapté au CPU. Chatterbox-Nano (110M) tournerait 3× plus vite que le temps réel sur 8 cœurs CPU, mais son support du français n'est pas confirmé. — [micdrop](https://micdrop.dev/blog/top-open-source-text-to-speech-models) ; [openvoxai](https://openvoxai.com/blog/best-free-local-tts-models-2026) (sources secondaires)
- Chatterbox « perd l'accent québécois » lors du clonage. — [remtav/voice-clone-app PR #8](https://github.com/remtav/voice-clone-app/pull/8)
- **Supertonic 3** : 31 langues sur CPU, mais Supertone a archivé le dépôt et arrêté le support. Licence OpenRAIL-M (usage commercial avec restrictions). — [résumé de roundups 2026](https://vdf.ai/blog/best-local-tts-models/) (secondaire)
- **XTTS-v2 (Coqui)** : clonage à partir d'environ 6 s, 17 langues dont le français. Le dépôt Coqui est archivé, le fork maintenu est celui d'Idiap (`pip install coqui-tts`). Licence CPML/« Other », essentiellement non commerciale. — [vantaige.io](https://vantaige.io/ai-tool/coqui-tts) ; [AIBase](https://model.aibase.com/models/details/1915693321445597186)
- **Qwen3-TTS 1.7B Base** (Apache 2.0) : clonage testé sur CPU en français québécois (un locuteur, extrait de 55 s avec transcription, température 0,9). Accent, timbre et intonation jugés « justes » à l'oreille. Aucune mesure de vitesse publiée. — [remtav/voice-clone-app PR #8](https://github.com/remtav/voice-clone-app/pull/8)
- Autres modèles cités avec du français : Phonon 40M (Gradium, CC BY-NC 4.0, non commercial), Marvis-TTS (anglais, français, allemand, Apache 2.0), un TTS open-weight de Mistral annoncé comme conservant l'accent de l'extrait de référence. — [micdrop](https://micdrop.dev/blog/top-open-source-text-to-speech-models) ; [MindStudio](https://www.mindstudio.ai/blog/what-is-mistral-open-weight-tts-model-voice-cloning) (secondaires)

### Inferences
- NeuTTS a un codec à environ 50 jetons/s (hypothèse, non vérifiée). Si c'est le cas, 119 tok/s sur Ryzen donnerait environ 2× le temps réel pour Air et environ 4× pour Nano, assez pour diffuser phrase par phrase. À mesurer.
- Qwen3-TTS 1.7B sur CPU sera probablement plus lent que le temps réel. Il peut servir hors ligne, par exemple pour pré-générer des répliques fixes de Merlin (accueil, formules) avec un accent québécois, mais pas pour la diffusion en direct.

### Gaps
- Aucune donnée vérifiée cette fois sur F5-TTS français, Fish Speech/OpenAudio, Orpheus multilingue, Sesame CSM, Zonos, MeloTTS-French, KittenTTS ou MaskGCT. De mémoire : ils sont pour la plupart pensés pour GPU, ou en anglais seulement (KittenTTS), ou sous licence non commerciale (F5-TTS, poids CC BY-NC). MeloTTS-French (MIT) tourne en temps réel sur CPU mais avec une qualité de type VITS. À vérifier.
- Les roundups 2026 se contredisent sur certains détails (licences, versions). Ils ont été traités comme secondaires.

## 5. edge-tts (voix en ligne Microsoft Edge, gratuites, non officielles)

### Takeaway
edge-tts donne les voix les plus naturelles en **fr-CA** sans GPU. Il est gratuit et diffuse le son en continu, mais il est fragile : en octobre 2026, Microsoft a changé le format des jetons et provoqué des erreurs 403 généralisées (surtout depuis la France et l'Europe). La version 7.3.0 a corrigé le problème trois jours plus tard. Il dépend d'un service non documenté, envoie le texte à Microsoft et n'offre aucune garantie. C'est une option « premium gratuite » à garder derrière un repli local automatique.

### Cited Findings
- Issue #490 ouverte le 10 oct. 2026 (edge-tts 7.2.8) : `WSServerHandshakeError: 403` sur le WebSocket speech.platform.bing.com. La liste des voix en HTTPS répondait encore 200. — [rany2/edge-tts#490](https://github.com/rany2/edge-tts/issues/490)
- Cause selon les commentateurs : nouveau format du jeton `Sec-MS-GEC` et passage de version `1-143.0.3650.75` à `2-155.0.4283.45`. Correctif dans la PR #492, puis « Resolved as of edge-tts 7.3.0 » par le mainteneur le 13 oct. 2026. La 7.3.1 corrige l'analyse des dates selon la locale. — [edge-tts#490](https://github.com/rany2/edge-tts/issues/490) ; [epub_to_audiobook PR #192](https://github.com/p0n1/epub_to_audiobook/pull/192)
- Panne quasi totale depuis la France, intermittente au Royaume-Uni et en Europe centrale. Un VPN américain fonctionnait. Aucun problème signalé en Amérique du Nord, mais un rapport depuis la Chine contredit la piste régionale. — [edge-tts#490](https://github.com/rany2/edge-tts/issues/490)
- Des projets francophones ont ajouté un repli gTTS en cas de 403, car toutes les voix sont touchées. — [tikvo PR #16](https://github.com/voldikiala29-hash/tikvo/pull/16)
- Pannes 403 antérieures similaires (issue #401). — [edge-tts#401](https://github.com/rany2/edge-tts/issues/401)
- Le fil ne parle ni des conditions d'utilisation ni de limites de débit confirmées. Les limites par IP restent spéculatives. — [edge-tts#490](https://github.com/rany2/edge-tts/issues/490)

### Inferences
- Un serveur au Québec est en Amérique du Nord, la région la moins touchée en octobre 2026. Le risque de rupture soudaine reste réel : environ une panne majeure par an, corrigée en quelques jours par une mise à jour.
- Le délai avant le premier son dépend du réseau (aller-retour WebSocket vers Microsoft). En général quelques centaines de ms, non mesuré dans une source citée.
- Usage non officiel d'un point d'accès Microsoft : zone grise au regard des conditions d'utilisation. À éviter pour des données sensibles (le texte des élèves part chez Microsoft).

### Gaps
- La liste exacte des voix fr-CA (SylvieNeural, AntoineNeural, JeanNeural, ThierryNeural) n'a pas été confirmée par une source lue cette fois. Elle repose sur la connaissance antérieure (`edge-tts --list-voices` permet de vérifier).
- Pas de mesure de délai publiée.

## 6. API navigateur Web Speech (speechSynthesis)

### Takeaway
Gratuite, sans charge pour le serveur, et diffusable naturellement phrase par phrase (une `SpeechSynthesisUtterance` par phrase). La qualité et la présence d'une voix fr-CA dépendent toutefois de l'OS. Il y a aussi des bogues connus : coupure vers 15 s dans Chrome sur ordinateur, et Safari muet si aucune voix ne correspond à la locale. C'est un bon repli côté client, pas une voix de marque.

### Cited Findings
- Chrome sur ordinateur (depuis la v55) arrête la lecture après environ 15 s, au moins sous Windows et Ubuntu. Readium parle d'un bogue au-delà d'environ 14 s avec les voix préchargées (voix réseau Google). — [compatibilité speech-synthesis](https://docs.w3cub.com/browser_support_tables/speech-synthesis) ; [Readium WebSpeech notes](https://readium.org/speech/docs/WebSpeech.html)
- Le contournement pause/resume n'est nécessaire que sur Chrome desktop avec des voix `localService: false`, et il casse speechSynthesis sur Android. — [phetsims/utterance-queue#60](https://github.com/phetsims/utterance-queue/issues/60)
- Chrome Android n'indique pas la langue ou région préférée de l'utilisateur, ce qui complique le choix d'une voix fr-CA. — [Readium](https://readium.org/speech/docs/WebSpeech.html)
- Safari : quand aucune voix ne correspond à la locale, l'utterance n'est pas prononcée (rapport fait avec en-CA). — [WebKit bug 243055](https://bugs.webkit.org/show_bug.cgi?id=243055)
- Firefox : bogues de getVoices() qui renvoie une liste vide, entre autres. — [Bugzilla 1666703](https://bugzilla.mozilla.org/show_bug.cgi?id=1666703)

### Inferences
- Découper en phrases courtes (moins de 14 s chacune) contourne le bogue des 15 s, ce qui correspond déjà au modèle de diffusion de Merlin.
- Sous Linux, Chrome et Firefox s'appuient sur speech-dispatcher/espeak-ng : qualité robotique, souvent sans fr-CA. Edge sous Windows expose des voix « Natural » en ligne, y compris fr-CA probablement. iOS et macOS ont en général des voix fr-CA (Amélie). À vérifier sur appareil.

### Gaps
- Aucune source trouvée sur la disponibilité précise des voix fr-CA par plateforme en 2026. L'exigence d'un geste utilisateur sur iOS pour démarrer la parole n'a pas été vérifiée par une source lue (connaissance antérieure).

## 7. Accent québécois par clonage sur CPU, et synthèse chiffrée

### Takeaway
Aucun modèle ouvert entraîné spécifiquement sur le québécois n'a été trouvé. La seule voie est le **clonage zero-shot** à partir d'un échantillon québécois. Les preuves les plus solides : Qwen3-TTS 1.7B reproduit l'accent (test d'un seul locuteur, sur CPU, lent), Pocket TTS retire l'accent anglais quand on clone une voix dans la langue cible, et Chatterbox perd l'accent québécois. NeuTTS Air (clonage en 3 s) n'a pas été testé sur le québécois.

### Cited Findings
- Qwen3-TTS reprend accent et intonation, et pas seulement le timbre, à partir d'un extrait avec transcription. Le test en québécois est « juste » à l'oreille. Le guide recommande de vérifier la transcription, les nombres et les homophones. — [remtav/voice-clone-app PR #8](https://github.com/remtav/voice-clone-app/pull/8)
- Chatterbox perd l'accent québécois. — [même PR](https://github.com/remtav/voice-clone-app/pull/8)
- Pocket TTS : cloner sa propre voix a bien retiré l'accent anglais. Le mainteneur recommande un audio de référence dans la langue cible. — [pocket-tts#118](https://github.com/kyutai-labs/pocket-tts/issues/118)
- Chiffres concrets recueillis :
  - Pocket TTS : environ 200 ms avant le premier fragment, environ 6× le temps réel sur M4, 2,3 à 2,5× sur une VM x86 de 4 vCPU, environ 500 Mo de RAM. — [pocket-tts](https://github.com/kyutai-labs/pocket-tts) ; [gladys-pocket-tts](https://github.com/guim31/gladys-pocket-tts)
  - Piper : RTF d'environ 0,15 sur i7-1255U, 208 ms TTFA à chaud sur Mac. — [localaimaster](https://localaimaster.com/blog/best-tts-without-gpu) ; [tts-bench](https://5uck1ess.github.io/tts-bench/mac-default/speed.html)
  - NeuTTS : 119 tok/s (Air) et 221 tok/s (Nano) sur Ryzen 9 HX 370, débit du LM seul. — [neutts](https://github.com/neuphonic/neutts)

### Inferences
- Pile recommandée pour Merlin, à valider par des tests d'écoute :
  1. **Principal (local)** : Pocket TTS, modèle français, voix clonée d'un homme québécois mûr dont on détient les droits, streaming phrase par phrase.
  2. **Alternative locale** : NeuTTS Air en GGUF Q4 avec clonage du même échantillon. Penser au watermark.
  3. **Option en ligne gratuite** : edge-tts fr-CA (par ex. AntoineNeural ou ThierryNeural pour une voix masculine), version 7.3.x ou plus, avec bascule automatique en cas de 403.
  4. **Repli instantané local** : Piper fr_FR (gilles ou tom, voix masculines, licences à vérifier).
  5. **Repli côté client** : speechSynthesis avec une voix fr-CA si elle est présente, sinon fr-FR.
- Pour pré-générer des répliques fixes avec un accent québécois de meilleure qualité : Qwen3-TTS 1.7B hors ligne.

### Gaps
- Aucune mesure de RTF ou de TTFA sur le portable cible : un banc local est indispensable.
- Les droits sur la voix clonée (consentement du locuteur) restent à régler. Aucune voix québécoise sous licence libre prête à cloner n'a été identifiée.
