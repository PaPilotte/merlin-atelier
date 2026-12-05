# La voix de Merlin

Serveur local de transcription et de synthèse vocale pour l'Atelier (et pour Hermes, s'il le veut).
Processeur seulement, gratuit, rien ne sort de la machine.

- **Oreilles** : [NVIDIA Canary 1B v2](https://huggingface.co/nvidia/canary-1b-v2) en int8
  ([onnx-asr](https://github.com/istupakov/onnx-asr)), **langue imposée** (français) ; les longues dictées sont
  découpées aux silences (Silero). Secours : Parakeet TDT 0.6B v3, plus léger mais qui *devine* la langue
  à chaque enregistrement (et glisse parfois vers l'anglais).
- **Voix** : [Kyutai Pocket TTS](https://github.com/kyutai-labs/pocket-tts), modèle français, en flux
  (licence CC-BY-4.0) ; secours : [Piper](https://github.com/rhasspy/piper) `fr_FR-tom-medium`.

## Installer

```bash
./installer.sh           # venv, modèles, service systemd utilisateur « merlin-voix », VOIX_URL dans ../.env
```

## API (127.0.0.1:8662, compatible OpenAI)

| | |
|---|---|
| `POST /v1/audio/transcriptions` | multipart `file` (WAV/FLAC/OGG ; WebM, MP3… avec ffmpeg) → `{"text"}` |
| `POST /v1/audio/speech` | `{"input", "voice"?, "response_format"?: pcm \| wav \| mp3 \| opus \| aac \| flac}` → audio en flux ; `X-Taux` = fréquence |
| `GET /voix`, `GET /sante` | voix disponibles ; état |

Couper la connexion arrête la synthèse aussitôt (interruption). Les noms de voix OpenAI (`alloy`…) donnent
la voix par défaut. mp3/opus demandent `ffmpeg` (`sudo apt install ffmpeg`).

## Réglages (`voix.env`, puis `systemctl --user restart merlin-voix`)

| Variable | Défaut | |
|---|---|---|
| `VOIX_DEFAUT` | `estelle` | estelle, marius, jean, javert, cosette, fantine, charles, paul, eponine, azelma, piper |
| `VOIX_FILS` | 4 | cœurs utilisés |
| `VOIX_STT` | `nemo-canary-1b-v2` | `nemo-parakeet-tdt-0.6b-v3` : plus léger et rapide, mais langue devinée |
| `VOIX_LANGUE_STT` | `fr` | langue imposée (Canary) |
| `VOIX_PORT` | 8662 | |
| `VOIX_DOSSIER` | `voix/voix-perso` | voix clonées : un `.wav` propre de 10 s par voix (le nom du fichier devient le nom de la voix). Le clonage demande d'accepter les conditions de `kyutai/pocket-tts` sur Hugging Face et `hf auth login`. |

## Brancher Hermes (messages vocaux Telegram, etc.)

Dans le `config.yaml` du profil Merlin (vérifier les clés dans la doc de ta version de Hermes :
`website/docs/user-guide/features/tts.md` et `voice-mode.md`) :

```yaml
stt:
  language: "fr"              # le défaut de Hermes est "en" !
  # Transcription par ce serveur : fournisseur « commande »
  provider: atelier
  providers:
    atelier:
      type: command
      command: "/home/pat/merlin-atelier/voix/transcrire-pour-hermes.sh {input_path}"
tts:
  provider: openai
  openai:
    base_url: "http://127.0.0.1:8662/v1"
    voice: "estelle"
```

`transcrire-pour-hermes.sh` envoie un fichier audio au serveur et écrit le texte sur sa sortie
(et dans `{output_dir}` s'il est donné en 2ᵉ argument).
