#!/usr/bin/env bash
# Transcription pour Hermes (fournisseur STT « commande ») : transcrire-pour-hermes.sh FICHIER [DOSSIER_SORTIE]
# Écrit le texte sur la sortie standard, et dans DOSSIER_SORTIE/transcript.txt si un dossier est donné.
set -euo pipefail
URL="${VOIX_URL:-http://127.0.0.1:8662}"
texte="$(curl -sf -F "file=@$1" "$URL/v1/audio/transcriptions" | python3 -c 'import json,sys; print(json.load(sys.stdin)["text"])')"
printf '%s\n' "$texte"
if [ -n "${2:-}" ] && [ -d "$2" ]; then printf '%s\n' "$texte" > "$2/transcript.txt"; fi
