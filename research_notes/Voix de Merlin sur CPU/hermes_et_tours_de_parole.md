# Hermes Agent (voix native) et boucle de conversation vocale interruptible dans le navigateur (état décembre 2026)

Méthode et limites des sources :
- Pour Hermes Agent, j'ai cloné le dépôt `NousResearch/hermes-agent` à son dernier commit (`a789234`, daté du 3 décembre 2026). J'ai lu directement la doc embarquée (`website/docs/...`) et le code (`gateway/platforms/api_server.py`, `hermes_cli/web_routers/audio.py`, `apps/desktop/src/lib/voice-barge-in.ts`, `pyproject.toml`). Les liens ci-dessous pointent vers ces fichiers sur GitHub (branche `main`). Le site `hermes-agent.nousresearch.com` n'était pas joignable depuis cette session.
- J'ai aussi cloné `ricky0123/vad` (commit du 12 septembre 2026, vad-web 0.0.31), `pipecat-ai/smart-turn` (9 novembre 2026, Smart Turn v3.2), `kyutai-labs/unmute` (9 septembre 2026) et le plugin turn-detector de `livekit/agents`.
- Plusieurs domaines n'étaient pas joignables depuis la session : huggingface.co, docs.livekit.io, docs.vad.ricky0123.com, bugs.webkit.org et developer.chrome.com. Les éléments issus de ces domaines viennent d'extraits de recherche web et sont signalés comme tels.

## A1. Fonctions vocales natives de Hermes Agent (STT, TTS, mode voix, config, variables d'environnement, valeurs par défaut)

### Takeaway
Hermes a une pile vocale complète. Côté STT, le défaut est **faster-whisper local** (modèle `base`, CPU int8), avec Groq, OpenAI, Mistral, xAI, ElevenLabs, DeepInfra et des fournisseurs « commande » ou plugin en option. Côté TTS, le défaut est **Edge TTS** (gratuit, sans clé, mais service Microsoft en ligne), avec Piper, KittenTTS et NeuTTS en local et sept fournisseurs payants. Un mode voix existe en CLI/TUI, dans l'app Desktop/Webapp (barge-in plein-duplex, TTS phrase par phrase) et sur Telegram/Discord (bulles vocales, salons vocaux Discord). **Attention : les valeurs par défaut sont anglaises.** `stt.language: "en"` et la voix Edge `en-US-AriaNeural` doivent être changées pour le fr-CA.

### Cited Findings
**STT (transcription)**
- Les messages vocaux Telegram, Discord, WhatsApp, Slack et Signal sont transcrits automatiquement et injectés comme texte. Les fournisseurs sont `local` (défaut, gratuit), `groq` (offre gratuite, `GROQ_API_KEY`), `openai` (`VOICE_TOOLS_OPENAI_KEY` puis `OPENAI_API_KEY`), `mistral`, `xai`, `elevenlabs` et `deepinfra`. — [tts.md (section STT)](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Configuration : `stt.enabled: true`, `stt.provider: "local"`, `stt.language: "en"` (indice global, `""` = auto-détection), `stt.streaming: false`, `stt.local.model: "base"` (choix : tiny, base, small, medium, large-v3, turbo). — [voice-mode.md, Configuration Reference](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md) ; [configuration.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/configuration.md)
- Ordre de résolution de la langue : `stt.<provider>.language`, puis `stt.language`, puis la variable `HERMES_LOCAL_STT_LANGUAGE`. La première chaîne non vide l'emporte. Comme `stt.language` vaut `"en"` par défaut, une langue de fournisseur laissée vide hérite donc de l'anglais, pas de l'auto-détection. — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Tailles approximatives de faster-whisper : tiny ~75 Mo, base ~150 Mo (défaut), small ~500 Mo, medium ~1,5 Go, large-v3 ~3 Go. Le modèle est téléchargé depuis huggingface.co au premier usage (miroir possible avec `HF_ENDPOINT` et `HF_HUB_DISABLE_XET=1`). — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Le code charge le modèle avec `device="auto"`/`compute_type="auto"`, épinglables via `stt.local.device` et `stt.local.compute_type`. Un repli sur `cpu` + `int8` évite les plantages d'auto-détection. — [speech/transcription/local.py](https://github.com/NousResearch/hermes-agent/blob/main/speech/transcription/local.py)
- Variables d'environnement de surcharge : `STT_GROQ_MODEL=whisper-large-v3-turbo` et `STT_OPENAI_MODEL=whisper-1`. Pour un moteur maison, `HERMES_LOCAL_STT_COMMAND` (gabarit avec `{input_path}`, `{output_dir}`, `{language}`, `{model}`) ou `stt.providers.<nom>: {type: command, command: ...}`, par exemple whisper.cpp ou Parakeet. — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md) ; [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- La STT en streaming (texte partiel pendant qu'on parle) n'existe que pour `openai`, `xai`, `elevenlabs` et les plugins. « Local whisper, Groq, Mistral and DeepInfra keep using the file path. » — [voice-mode.md, Live transcription](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- Un filtre d'hallucinations Whisper reconnaît 26 phrases connues (« Thank you for watching »…) en plusieurs langues, plus une regex pour les répétitions. — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)

**TTS (synthèse)**
- Onze fournisseurs sont pris en charge : Edge TTS (défaut, gratuit, sans clé), ElevenLabs, OpenAI, MiniMax, Mistral Voxtral, Gemini (offre gratuite), xAI, DeepInfra, et en local gratuit NeuTTS, KittenTTS et Piper. — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Clés de configuration : `tts.provider: "edge"`, `tts.speed: 1.0`, `tts.edge.voice: "en-US-AriaNeural"` (« 322 voices, 74 languages »), `tts.streaming.min_len: 20` (première phrase la plus courte, en caractères), `tts.piper.voice: en_US-lessac-medium`, `tts.neutts.model: neuphonic/neutts-air-q4-gguf` avec `device: cpu`, `tts.kittentts.model: KittenML/kitten-tts-nano-0.8-int8`, et `tts.openai.base_url` pour viser un serveur compatible OpenAI (par ex. Kokoro-FastAPI, avec `tts.openai.language` envoyé comme `lang_code`). — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Piper est local et tourne sur CPU. Il couvre 44 langues, dont le français, avec des niveaux x_low/low/medium/high. Les voix sont téléchargées automatiquement (~20–90 Mo) dans `~/.hermes/cache/piper-voices/`. — [tts.md, Piper](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Les moteurs locaux (Piper, KittenTTS) sont préchargés quand la lecture vocale est activée, via un système de « lease » (`POST /api/audio/tts-lease`), et déchargés après `tts.keep_warm_seconds` (défaut 60 s). — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Le TTS en streaming découpe le texte en phrases (min. 20 caractères), retire le markdown, les emoji et `<think>`, puis joue phrase par phrase. Les fournisseurs à PCM « chunké » (ElevenLabs, OpenAI) streament l'audio ; les autres, Edge compris, synthétisent chaque phrase complète. — [voice-mode.md, Streaming TTS](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- Des fournisseurs TTS « commande » (`tts.providers.<nom>: {type: command, command: "... {input_path} ... {output_path}"}`) et des plugins Python (`ctx.register_tts_provider()`) permettent de brancher n'importe quel moteur local. — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)

**Mode voix**
- En CLI (`hermes`, `/voice on|off|tts|status`), Ctrl+B lance l'enregistrement. La détection de silence repose sur un seuil RMS de 200 et 3,0 s de silence par défaut (`voice.silence_threshold`, `voice.silence_duration`), avec arrêt après 15 s sans parole. La boucle est continue. — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- Le barge-in est plein-duplex : le micro reste ouvert pendant la génération et la lecture. Le plancher de bruit est calibré sur la pièce silencieuse avant la lecture. Réglages : `voice.barge_in` (défaut actif), `voice.barge_in_threshold_multiplier: 3.0`, `voice.barge_in_grace_seconds: 0.5`. Le modèle reçoit ensuite une note indiquant que sa réponse a été coupée. — [voice-mode.md, Barge-in](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- `voice.stop_phrases: ["stop"]` : dire exactement la phrase termine la conversation vocale ; la liste est personnalisable (par ex. « arrête »). — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- `auxiliary.voice_chat` permet de faire répondre les tours vocaux par un modèle plus rapide, avec le raisonnement désactivé par défaut sur ces tours. — [voice-mode.md, Voice chat model](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- Passerelles : `voice.auto_tts` / `auto_tts_mode` pour les réponses vocales sur Telegram (bulle Opus .ogg, ffmpeg requis pour Edge et Piper) et Discord. Le bot Discord peut aussi rejoindre un salon vocal, écouter et répondre à voix haute. — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md) ; [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)
- Desktop propose aussi un mode `voice.voice_chat_mode: gpt-live` (OpenAI `gpt-live-1` en WebRTC, plein-duplex, facturé 0,05 $/min). C'est payant, donc hors contrainte. — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)

### Inferences
- Pour Merlin en fr-CA, il faudrait au minimum `stt.language: "fr"` (ISO-639-1 ; Whisper n'a pas de variante fr-CA) et une voix Edge française, ou `tts.provider: piper` avec une voix `fr_FR-*`. Les noms précis des voix Edge fr-CA (par ex. `fr-CA-SylvieNeural`, `fr-CA-AntoineNeural`) relèvent de mes connaissances et n'ont pas été vérifiés ici. Le catalogue Piper (VOICES.md) ne semble pas proposer d'accent québécois (non vérifié).
- Edge TTS est gratuit mais dépend d'un service Microsoft non officiel en ligne. Ce n'est donc pas « local ». Piper est l'option 100 % CPU locale déjà intégrée.
- faster-whisper `base` sur CPU est rapide mais faible en français ; `small` ou `turbo` (large-v3-turbo) donnent un meilleur français au prix de la latence et de la RAM (déduit des tailles ; aucune mesure fr sur CPU dans la doc Hermes).

### Gaps
- La doc Hermes ne donne aucune mesure de latence STT ou TTS sur CPU.
- Je n'ai pas pu vérifier le site de documentation hébergé (domaine bloqué). Je me suis fié à la doc du dépôt au 3 décembre 2026.

## A2. L'API server expose-t-il de l'audio (`/v1/audio/*`, realtime, websocket) ?

### Takeaway
**Non.** L'API server compatible OpenAI (port 8642 : `/v1/chat/completions`, `/v1/responses`, `/v1/runs`, `/api/sessions/*`…) annonce explicitement `"audio_api": False, "realtime_voice": False` et ne propose ni `/v1/audio/transcriptions` ni `/v1/audio/speech`. Les endpoints audio existent, mais dans le **serveur web Dashboard/Webapp** (`hermes dashboard`, FastAPI, port 9119 par défaut) sous `/api/audio/*`, avec une authentification propre (tickets de socket) : ils ne font pas partie de l'API OpenAI.

### Cited Findings
- Le tableau des capacités de l'API server contient `"skills_api": True, "audio_api": False, "realtime_voice": False`. — [gateway/platforms/api_server.py (l. ~56)](https://github.com/NousResearch/hermes-agent/blob/main/gateway/platforms/api_server.py)
- Endpoints documentés de l'API server : `POST /v1/chat/completions`, `POST /v1/responses` (avec `previous_response_id` et conversations nommées), `GET/DELETE /v1/responses/{id}`, `GET /v1/models`, `GET /v1/capabilities`, `/v1/runs` (+ `/events` en SSE, `/stop`, `/approval`, `/clarify`), `/api/jobs`, `/api/sessions/*`, `/v1/skills`, `/v1/toolsets` et `/health`. Aucune route audio. Tous les flux SSE émettent un `: keepalive` après 10 s sans événement. — [api-server.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/api-server.md)
- Le serveur web (router FastAPI) expose `POST /api/audio/transcribe` (audio en data-URL base64, filtre d'hallucinations), `GET /api/audio/voice-config`, `POST /api/audio/speak`, `POST /api/audio/tts-lease`, `POST /api/audio/stt-lease`, `WS /api/audio/transcribe-stream`, `WS /api/audio/speak-stream` et `/api/audio/voice-live/*`. — [hermes_cli/web_routers/audio.py](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/web_routers/audio.py)
- Protocole de `WS /api/audio/speak-stream` : le client envoie des trames `{"text": "..."}` au fil des deltas du LLM, puis `{"done": true}` ; `{"stop": true}` ou une déconnexion valent barge-in. Le serveur répond `{"type":"start","sample_rate":N,"channels":1}`, puis des trames PCM int16 binaires, puis `{"type":"end"}`. La socket n'accepte qu'un ticket émis via `/api/webapp/socket-ticket`. Pour Edge, synthèse phrase par phrase puis conversion en PCM. — [audio.py, speak_stream_ws](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/web_routers/audio.py)
- Port par défaut du serveur web : `port: int = 9119`. — [hermes_cli/web_server.py](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/web_server.py)
- « The Webapp (the desktop UI in a browser) always relays » vers `/api/audio/transcribe` et la socket de synthèse : les clés restent sur l'hôte. — [voice-mode.md, client-direct voice](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)

### Inferences
- l'Atelier pourrait réutiliser les moteurs STT/TTS de Hermes de deux façons. (a) Appeler le serveur dashboard `/api/audio/*` depuis le backend SvelteKit ; c'est une API interne non documentée comme API publique, avec auth par ticket et susceptible de changer. (b) Plus robuste : importer directement les modules Python de Hermes (`speech.transcription`, `tools.tts_tool`) ou lancer faster-whisper/Piper dans un petit service à part, puis envoyer le texte à `/v1/responses` comme aujourd'hui.
- Le protocole `speak-stream` (texte incrémental entrant, PCM sortant, `stop` pour le barge-in) est un bon modèle à reproduire côté l'Atelier.

### Gaps
- Je n'ai pas vérifié en détail si `/api/audio/*` accepte une authentification par clé (Bearer) utilisable depuis un serveur tiers, ni la stabilité promise de ces routes.

## A3. Emplacement du venv Python et installation de faster-whisper / edge-tts

### Takeaway
Avec le script d'installation POSIX, le code est dans `~/.hermes/hermes-agent/` et les données dans `~/.hermes/`. Les dépendances Python ne sont plus gérées dans un `venv/` classique mais par le gestionnaire « PM », qui gère des générations de Python. **faster-whisper (extra `voice`) et edge-tts (extra `edge-tts`) ne sont PAS dans `[all]` depuis le 12 mai 2026** : ils s'installent à la demande (lazy install via PM) au premier usage ou via `hermes tools`.

### Cited Findings
- Tableau d'installation : « POSIX source script | `~/.hermes/hermes-agent/` | `~/.local/bin/hermes` wrapper | `~/.hermes/` ». `HERMES_HOME` sélectionne le répertoire de données. — [installation.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/getting-started/installation.md)
- « Source installers provision the required tools plus Python. They select the `all` Python extra. » Ailleurs : « Desktop does not replace that command with a guessed `venv` path ». Un ancien `venv/` ou `.venv` d'avant PM est migré. — [package-management.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/reference/package-management.md)
- `pyproject.toml`, à propos de `[all]` : « Removed from [all] on 2026-05-12 (covered by lazy-install): … edge-tts, … voice (faster-whisper), … tts-premium (elevenlabs) ». Extras : `edge-tts = ["edge-tts==7.3.1"]`, `voice` = faster-whisper==1.2.1 + sounddevice + numpy (av épinglé), `piper = ["piper-tts==1.8.0"]`, `neutts = ["neutts[all]==1.4.1; python<3.14"]`. — [pyproject.toml](https://github.com/NousResearch/hermes-agent/blob/main/pyproject.toml)
- Installation explicite depuis le checkout : `cd ~/.hermes/hermes-agent && python -c "import pm; pm.sync_venv(['piper'], explicit=True)"`, ou `hermes pm install --extra NAME`. Les installations paresseuses dépendent de `security.allow_lazy_installs`. — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md) ; [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md) ; [package-management.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/reference/package-management.md)
- Pour un outil tiers, `hermes pm environment NAME --extra EXTRA` crée un environnement isolé `HERMES_HOME/environments/NAME` et imprime le chemin de son Python. La doc précise : « Never `pip install` into the result. » — [package-management.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/reference/package-management.md)

### Inferences
- Sur le portable, `~/.hermes/hermes-agent/venv` n'existe probablement pas ou est obsolète si l'installation est récente. Pour trouver le bon Python, utiliser `hermes pm environment` ou vérifier ce que pointe le wrapper `~/.local/bin/hermes`. Ne pas faire de `pip install` à la main dans l'environnement de Hermes.

### Gaps
- Le chemin exact des « générations » PM sur disque n'a pas été extrait (la doc renvoie au reference, non lu en entier).

## A4. Latence typique de Hermes (time-to-first-token)

### Takeaway
La doc ne donne **aucun chiffre** de TTFT. La latence dépend surtout du fournisseur LLM choisi et des appels d'outils. Hermes mesure ce TTFT en télémétrie par tranches, mais ne publie pas de valeurs.

### Cited Findings
- Métriques internes : `hermes.model_route.count` avec `ttft_bucket` (« time to first token… per provider/model »), et `hermes.gateway.reply_latency` par tranches (`lt_2s` … `gte_60s`) entre message accepté et premier texte visible. — [relay-shared-metrics.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/developer-guide/relay-shared-metrics.md)
- Leviers documentés : `auxiliary.voice_chat` (modèle plus rapide pour les tours vocaux, raisonnement coupé par défaut). — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- Les appels d'outils peuvent représenter 30 à 80 % de la latence avant le premier token de la réponse finale (Deepgram, données éditeur). — [Deepgram](https://deepgram.com/blog/real-time-voice-ai-stack-agents-architecture-guide)

### Inferences
- Il faut mesurer le TTFT réel de Merlin, de la requête `/v1/responses` stream au premier `response.output_text.delta`. C'est probablement le poste dominant du budget, d'autant que Hermes injecte un gros prompt système (outils, mémoire, skills) ; c'est une hypothèse à vérifier.

### Gaps
- Aucun benchmark public de TTFT Hermes trouvé.

## B1. Silero VAD dans le navigateur (@ricky0123/vad-web)

### Takeaway
vad-web 0.0.31 fait tourner Silero (modèles `legacy`, `v5`, `v6` ; **v6 recommandé**, frames de 512 échantillons à 16 kHz, soit 32 ms) via onnxruntime-web dans un AudioWorklet. La fin de parole se règle par **`redemptionMs`** (défaut 1400 ms ; les anciennes versions utilisaient `redemptionFrames`). Sur iOS Safari, les risques connus concernent le chargement des fichiers wasm/worklet et le routage audio. Je n'ai pas trouvé de mesure fiable du coût CPU sur téléphone.

### Cited Findings
- Algorithme : on passe à l'état « speaking » au-dessus de `positiveSpeechThreshold`. On en sort après `redemptionMs` de frames sous `negativeSpeechThreshold`, puis le segment est rejeté s'il dure moins de `minSpeechMs` (`onVADMisfire`). — [docs/user-guide/algorithm.md](https://github.com/ricky0123/vad/blob/master/docs/user-guide/algorithm.md)
- Défauts de `MicVAD` : `positiveSpeechThreshold 0.3`, `negativeSpeechThreshold 0.25`, `redemptionMs 1400`, `preSpeechPadMs 800`, `minSpeechMs 400`, `model "legacy"` (v5/v6 possibles), `processorType "auto" | "AudioWorklet" | "ScriptProcessor"`, et `getStream`/`pauseStream`/`resumeStream` personnalisables (contraintes getUserMedia). `submitUserSpeechOnPause` existe aussi. `onSpeechEnd` reçoit un `Float32Array` à 16 kHz. — [docs/user-guide/api.md](https://github.com/ricky0123/vad/blob/master/docs/user-guide/api.md)
- Modèles : « "legacy" is still the default for backward compatibility, but we will switch the default to "v6" soon. Using "v6" is recommended. » Frames : 512 échantillons (v5/v6), 1536 (legacy). — [docs/user-guide/models.md](https://github.com/ricky0123/vad/blob/master/docs/user-guide/models.md)
- Auto-hébergement : il faut servir `vad.worklet.bundle.min.js` et les `.onnx` (`baseAssetPath`), plus les `.wasm` **et les `.mjs`** d'onnxruntime-web (`onnxWASMBasePath`). Sans configuration, tout est chargé depuis un CDN. Dépendance déclarée `onnxruntime-web ^1.17.0`. — [docs/user-guide/browser.md](https://github.com/ricky0123/vad/blob/master/docs/user-guide/browser.md) ; [packages/web/package.json](https://github.com/ricky0123/vad/blob/master/packages/web/package.json)
- Un README tiers (non vérifié) affirme qu'onnxruntime-web WASM « échoue silencieusement » sur iPhone depuis iOS 16.4. Il rappelle que l'AudioWorklet doit être de même origine et requiert iOS Safari 14.5 ou plus. — [web-vad README (jsDelivr)](https://cdn.jsdelivr.net/npm/web-vad@0.0.6/README.md) (affirmation isolée, à tester)
- Hermes Desktop/Webapp n'utilise **pas** Silero pour le barge-in mais un détecteur d'énergie RMS : calibration de 400 ms sur la pièce silencieuse, multiplicateur 3,5, majorité de 80 % sur 300 ms, seuil minimal relevé pendant la lecture, grâce de 500 ms. Un `MediaRecorder` tourne en pré-roll pour ne pas perdre les premiers mots. — [apps/desktop/src/lib/voice-barge-in.ts](https://github.com/NousResearch/hermes-agent/blob/main/apps/desktop/src/lib/voice-barge-in.ts)

### Inferences
- Réglage de départ pour une conversation : `model: "v6"`, `redemptionMs` entre 500 et 800 ms si un détecteur de tour (B2) confirme ensuite (1400 ms sinon), `preSpeechPadMs` d'environ 300 à 500 ms, `minSpeechMs` d'environ 250 ms. Pendant la lecture TTS, relever `positiveSpeechThreshold` (vers 0,6–0,7) pour limiter les faux barge-in dus à l'écho. Ce sont des déductions, pas des recommandations publiées.
- Il faut servir les assets soi-même, en même origine, avec des versions épinglées, et tester sur un vrai iPhone.

### Gaps
- Pas de chiffre de CPU ou de batterie pour Silero web sur Android ou iPhone. Le site de doc vad-web et le traqueur d'issues n'ont pas été consultés (domaine ou GraphQL bloqué).

## B2. Détection de fin de tour au-delà du silence (Smart Turn, turn-detector LiveKit)

### Takeaway
**Pipecat Smart Turn v3.2** est le meilleur choix pour un CPU : modèle audio natif (prosodie, pas de texte), ~8 M de paramètres, int8 de 8 Mo, **français inclus** (23 langues), environ 10 à 100 ms sur CPU, licence BSD-2. On le lance seulement quand Silero détecte environ 200 ms de silence. Le **turn-detector de LiveKit** travaille sur le texte transcrit (petit LLM), demande moins de 500 Mo de RAM, est multilingue d'après sa doc et a une licence modèle spécifique. Le plugin dédié est déprécié au profit de `livekit.agents.inference.TurnDetector`.

### Cited Findings
- Smart Turn v3.2 : 23 langues dont le français ; « Runs in as little as 10ms on some CPUs, and under 100ms on most cloud instances » ; CPU int8 8 Mo, GPU fp32 32 Mo ; base Whisper Tiny + classifieur linéaire, ~8 M de paramètres ; licence BSD 2-clause ; environ 65 ms sur une instance Pipecat Cloud 1x. — [smart-turn README](https://github.com/pipecat-ai/smart-turn/blob/main/README.md)
- Entrée : PCM mono 16 kHz, jusqu'à 8 s (audio du tour courant, complété par du padding de zéros au début). À utiliser avec Silero : le lancer quand la VAD détecte un silence, et relancer sur tout le tour si l'utilisateur reprend. — [smart-turn README](https://github.com/pipecat-ai/smart-turn/blob/main/README.md)
- « Only once the speaker has been silent for 200ms does Smart Turn actually run. » — [data_generation_contribution_guide.md](https://github.com/pipecat-ai/smart-turn/blob/main/docs/data_generation_contribution_guide.md)
- L'annonce de v3 cite environ 12 ms sur CPU et une accélération d'environ 100× par rapport à v2 ; un tableau par langue inclut le français (extrait de recherche, page non ouverte). — [Daily blog](https://www.daily.co/blog/announcing-smart-turn-v3-with-cpu-inference-in-just-12ms/) ; [v3.1](https://www.daily.co/blog/improved-accuracy-in-smart-turn-v3-1/)
- Turn-detector LiveKit : « This plugin is deprecated … Use `livekit.agents.inference.TurnDetector` … replaces both the English [and multilingual models] » ; tourne sur CPU, « <500MB of RAM » ; modèle sous « LiveKit Model License » ; code sous Apache-2.0. — [livekit-plugins-turn-detector README](https://github.com/livekit/agents/blob/main/livekit-plugins/livekit-plugins-turn-detector/README.md)
- Selon une étude de 2026 rapportée par Deepgram, une VAD acoustique avec un seuil de 320 ms produit 60 % d'interruptions prématurées (donnée éditeur). — [Deepgram](https://deepgram.com/blog/real-time-voice-ai-stack-agents-architecture-guide)

### Inferences
- Smart Turn pourrait tourner **dans le navigateur** (ONNX 8 Mo via onnxruntime-web, déjà chargé pour Silero) ou sur le serveur CPU. Dans le navigateur, on économise un aller-retour, mais il faut extraire les features Whisper (log-mel) en JS ; je n'ai pas vérifié qu'un portage web existe. La version serveur (Python, ~10–100 ms) est la plus simple.
- Le détecteur LiveKit dépend du transcript, donc d'une STT en streaming, et l'écosystème LiveKit est plus lourd. Il convient moins à une STT par fichier (faster-whisper) ; c'est une déduction.

### Gaps
- Je n'ai pas obtenu de précision chiffrée de Smart Turn en français ni de latence sur un CPU de portable (Hugging Face inaccessible). La liste exacte des langues du TurnDetector LiveKit actuel n'a pas été vérifiée (docs.livekit.io inaccessible).

## B3. Barge-in, annulation d'écho (AEC) et pièges mobiles

### Takeaway
Le point délicat est **l'écho de la voix de Merlin dans le micro**. Chrome n'applique historiquement l'AEC qu'à l'audio joué par des éléments média (`<audio>`), pas à la Web Audio API. Contournement : router l'AudioContext vers un `<audio>` via `createMediaStreamDestination()`. Safari et Firefox annuleraient aussi la Web Audio. Sur iOS, ouvrir le micro bascule la session audio en mode « appel » : sortie vers l'écouteur ou volume réduit, et craquements signalés sur la bêta iOS 27. La Audio Session API (`navigator.audioSession.type = "play-and-record"`) aide en partie. Hermes, lui, s'appuie sur un seuil d'énergie adaptatif plutôt que de faire confiance à l'AEC.

### Cited Findings
- Selon plusieurs sources, Chromium n'applique pas l'AEC à l'audio Web Audio, seulement aux éléments média HTML. Contournement : `<audio>.srcObject = ctx.createMediaStreamDestination().stream`. Safari et Firefox appliqueraient l'AEC aussi à la Web Audio. Le bug Chromium 933677 était cité comme ouvert (statut 2026 non vérifié). — [Focused Labs (dev.to)](https://dev.to/focusedlabs/echo-cancellation-with-web-audio-api-and-chromium-1f8m) ; [atmoky known issues](https://docs.atmoky.com/known-issues) ; [Babylon.js forum](https://forum.babylonjs.com/t/browser-audio-cancellation-doesnt-work-using-babylons-sound-component/16759)
- Chrome a publié un billet « More native echo cancellation », c'est-à-dire l'AEC du système d'exploitation (contenu non lu : domaine bloqué). Un développeur Zoom note que Chrome ne peut annuler que l'audio joué par Chrome. — [Chrome blog](https://developer.chrome.com/blog/more-native-echo-cancellation) ; [Zoom dev forum](https://devforum.zoom.us/t/issupportchromewideaec-sniffs-browser-name-version-breaking-echo-cancellation-on-microsoft-edge/145288)
- Code Hermes : « echoCancellation does not reliably cancel same-app playback on Windows ». D'où un plancher de bruit calibré seulement hors lecture, un seuil de déclenchement relevé pendant la lecture, et `barge_in_threshold_multiplier` réglable (par ex. 1,5 pour un casque Bluetooth HFP). — [voice-barge-in.ts](https://github.com/NousResearch/hermes-agent/blob/main/apps/desktop/src/lib/voice-barge-in.ts) ; [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md)
- iOS, d'après des extraits de recherche (bugs.webkit.org inaccessible) :
  - WebKit 326286 (bêta iOS 27) : craquements pendant la lecture, en Web Audio comme en `<audio>`, quand un micro avec echoCancellation est ouvert ; propre sur iOS 18.7 et macOS ; `latencyHint` ou AudioContext unique sans effet.
  - WebKit 295889 : getUserMedia fait passer un MP3 du haut-parleur à l'écouteur, et il y reste après l'arrêt du flux.
  - Contournement courant : `echoCancellation:false` (WebKit 294623, Apple forums), ce qui réintroduit l'écho. — [WebKit 326286](https://bugs.webkit.org/show_bug.cgi?id=326286) ; [WebKit 295889](https://bugs.webkit.org/show_bug.cgi?id=295889) ; [WebKit 294623](https://bugs.webkit.org/show_bug.cgi?id=294623) ; [Apple forums](https://developer.apple.com/forums/thread/832452)
- Audio Session API : `navigator.audioSession.type` accepte « auto », « playback », « transient », « transient-solo », « ambient » et « play-and-record » (expérimental, à régler **avant** getUserMedia). Des rapports utilisateurs WebKit décrivent une session restée en play-and-record après fermeture du micro (correctif : passer à `playback` puis `auto`) et une baisse au volume « appel » à l'ouverture du micro malgré tout. — [MDN Audio Session API](https://developer.mozilla.org/en-US/docs/Web/API/Audio_Session_API) ; [W3C Audio Session](https://w3c.github.io/audio-session/) ; [WebKit 218012](https://bugs.webkit.org/show_bug.cgi?id=218012)

### Inferences
- Stratégie robuste, déduite des sources :
  1. Garder le micro ouvert en continu avec `echoCancellation:true, noiseSuppression:true, autoGainControl:true`. Sur Chrome, jouer la voix via un `<audio>` alimenté par un MediaStreamDestination pour bénéficier de l'AEC.
  2. Pendant la lecture, rendre la VAD plus exigeante (seuil plus haut, ~200–300 ms de parole soutenue avant de couper), sur le modèle de Hermes.
  3. Au déclenchement : faire un fondu court (~50 ms) sur le gain, vider la file audio, envoyer « stop » à la synthèse et annuler le flux LLM (abort du fetch SSE ; `/v1/runs/{id}/stop` si l'on passe par runs).
  4. Mémoriser le texte effectivement prononcé, pour indiquer à Merlin où il a été coupé (Hermes le fait nativement).
  5. Sur iOS, proposer « casque recommandé » et un bouton push-to-talk de secours.
- Un ordinateur avec haut-parleurs proches du micro reste le cas le plus difficile. Les casques suppriment presque tout le problème.

### Gaps
- Je n'ai pas pu vérifier le statut 2026 du bug Chromium 933677 ni le contenu du billet Chrome sur l'AEC native. Je n'ai pas non plus trouvé de mesure du comportement de l'AEC Android Chrome avec Web Audio.

## B4. Lecture audio en streaming dans le navigateur, autoplay iOS, wake lock

### Takeaway
Le motif standard, celui de Hermes Desktop, consiste à recevoir du **PCM int16 par WebSocket**, phrase par phrase, et à le planifier dans **un seul AudioContext**, créé ou repris lors d'un geste utilisateur, avec une horloge de lecture (`nextStartTime`). Pour le barge-in, on arrête les sources et on vide la file. MediaSource et MP3 sont possibles mais moins précis. iOS exige que l'AudioContext soit débloqué par un geste (tap) ; le Screen Wake Lock API évite la mise en veille.

### Cited Findings
- Hermes Desktop : « the reply text is fed live into a per-reply speech WebSocket as the model generates it … one socket and one audio clock per reply, no per-sentence connection gaps ». Le serveur envoie `sample_rate` dans la trame `start` parce que « the client opens its AudioContext at whatever rate the start frame carries ». — [voice-mode.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/voice-mode.md) ; [audio.py](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/web_routers/audio.py)
- Le découpage en phrases de Hermes (`SentenceChunker`, min. 20 caractères, `tts.streaming.min_len`) sert aux surfaces CLI, TUI et Desktop. — [tts.md](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/tts.md)

### Inferences
- Pour l'Atelier : décoder le PCM et le planifier via `AudioBufferSourceNode` (ou un AudioWorklet à tampon circulaire). Faire un `ctx.resume()` au tap « Parler à Merlin », jouer un buffer silencieux pour débloquer iOS, et poser `navigator.wakeLock.request('screen')` pendant la conversation, à reprendre sur `visibilitychange`. Ce sont des pratiques courantes tirées de mes connaissances (Wake Lock pris en charge par Safari 16.4+, à revérifier), non vérifiées dans cette session.
- La première phrase devrait être courte : `min_len` faible et premier fragment coupé à la virgule pour réduire le délai avant le premier son.

### Gaps
- Je n'ai pas consulté de source primaire (MDN/WebKit) sur le déblocage de l'autoplay iOS ni sur la prise en charge du Wake Lock en 2026 : dépriorisé par manque d'appels, et domaines bloqués.

## B5. Piles de référence open source et adéquation à un serveur CPU

### Takeaway
**Kyutai Unmute** est hors de portée : il exige un GPU CUDA d'au moins 16 Go de VRAM. **Pipecat** est le cadre le plus pertinent à étudier : pipeline en cascade, Silero + Smart Turn locaux sur CPU, transports WebRTC/WebSocket. **LiveKit Agents** suppose un serveur LiveKit (SFU). Le meilleur modèle à imiter reste sans doute **la propre implémentation de Hermes** : relais `/api/audio/*`, socket speak-stream, barge-in par énergie.

### Cited Findings
- Unmute : « Hardware: a GPU with CUDA support and at least 16 GB VRAM. Architecture must be x86_64 ». La latence TTS passe de ~750 ms (une L40S) à ~450 ms (GPU séparés). Il fonctionne avec n'importe quel LLM texte et repose sur Kyutai STT/TTS (delayed-streams-modeling). — [unmute README](https://github.com/kyutai-labs/unmute/blob/main/README.md)
- Pipecat : `LocalSmartTurnAnalyzerV3` (depuis v0.0.85) pour l'inférence ONNX locale sur CPU, poids embarqués. — [smart-turn README](https://github.com/pipecat-ai/smart-turn/blob/main/README.md) ; [Pipecat docs (extrait)](https://docs.pipecat.ai/server/utilities/turn-detection/smart-turn-overview)
- LiveKit Agents : le turn detector tourne « on the same server hosting your agents », sur CPU (<500 Mo de RAM). — [livekit turn-detector README](https://github.com/livekit/agents/blob/main/livekit-plugins/livekit-plugins-turn-detector/README.md)

### Inferences
- RealtimeSTT/RealtimeTTS (KoljaB), Vocode, HF speech-to-speech et les serveurs MCP « voice-mode » n'ont pas été examinés dans cette session (budget d'appels). D'après mes connaissances, non vérifiées : RealtimeSTT combine WebRTC-VAD + Silero + faster-whisper côté serveur et vise plutôt le micro local ou le GPU ; HF speech-to-speech est pensé pour le GPU ou Apple MLX. À vérifier.

### Gaps
- Je n'ai pas vérifié l'état 2026 de RealtimeSTT/RealtimeTTS, Vocode, HF speech-to-speech ni des MCP voice-mode.

## B6. Budget de latence attendu pour une cascade VAD → STT → LLM → TTS sur CPU

### Takeaway
Les guides d'éditeurs visent environ **0,7–1,1 s** entre la fin de la parole et le premier son, avec GPU ou API cloud. Sur un CPU de portable avec faster-whisper et Piper, et un LLM distant via Hermes, il est réaliste d'attendre **1,5–3 s** (estimation, non mesurée). Le TTFT de Hermes et le délai de fin de tour dominent. Le levier principal : streamer le LLM vers la TTS phrase par phrase et chevaucher les étapes.

### Cited Findings
- La fenêtre se mesure de la fin de parole au premier son ; endpointing de 150 à 300 ms ; cadre dit « 800 ms rule ». — [AWS Builder Center](https://builder.aws.com/content/3JDFAfXBiuwPP5MPzgf4RUWSAIp/the-800ms-rule-budgeting-latency-for-a-real-time-voice-agent-on-aws)
- Exemple de décomposition P50 d'environ 680 ms (capture/endpointing, STT, réseau, TTFT du LLM, TTFB de la TTS, tampon). Streamer les tokens vers la TTS par phrase ou proposition est le levier principal. — [ElevenLabs](https://elevenlabs.io/blog/voice-agent-latency-optimization)
- Exemple en cascade d'environ 1,1 s (STT 350 ms, LLM 375 ms). — [Twilio](https://www.twilio.com/en-us/blog/developers/best-practices/guide-core-latency-ai-voice-agents)
- Une mesure réelle donne P50 1,4 s et P95 3,4 s ; latence perçue = délai de fin d'énoncé + TTFT du LLM + TTFB de la TTS. — [HF blog, latency playbook](https://huggingface.co/blog/dvalle08/voice-agent-latency-playbook)
- Pour Unmute sur GPU, la TTS seule prend ~450–750 ms. — [unmute README](https://github.com/kyutai-labs/unmute/blob/main/README.md)

### Inferences
Budget indicatif pour l'Atelier, entièrement déduit, à mesurer :
| Étape | Estimation |
|---|---|
| Silence VAD (`redemptionMs`) | 500–800 ms, ou ~200–300 ms plus ~50–100 ms de Smart Turn |
| Envoi et STT faster-whisper small int8 sur ~5 s d'audio | plusieurs centaines de ms à plus d'une seconde selon le CPU |
| TTFT Hermes, puis première phrase complète | inconnu, à mesurer |
| Piper sur la première phrase | quelques centaines de ms |
| Tampon de lecture | ~50–100 ms |

- Deepgram signale que les appels d'outils peuvent ajouter 30–80 % de latence ([Deepgram](https://deepgram.com/blog/real-time-voice-ai-stack-agents-architecture-guide)) : il vaut mieux limiter les outils sur les tours vocaux (`auxiliary.voice_chat`).

### Gaps
- Aucune mesure de faster-whisper ou de Piper en français sur ce portable (16 Go, CPU seul). Il faut un benchmark local.
