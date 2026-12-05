#!/usr/bin/env bash
# Installe la voix de Merlin : transcription (Canary, français imposé) + synthèse (Pocket TTS, Piper en secours).
# 100 % local, sur processeur, gratuit. ~3 Go de disque, ~3 Go de RAM en marche. Idempotent.
set -euo pipefail
cd "$(dirname "$0")"
ICI="$(pwd)"
vert() { printf '\033[32m%s\033[0m\n' "$*"; }
jaune() { printf '\033[33m%s\033[0m\n' "$*"; }

# 1. Python ≥ 3.10 dans un venv (uv s'il est là : bien plus rapide)
if command -v uv >/dev/null; then
  [ -x .venv/bin/python ] || uv venv --python 3.12 .venv
  vert "→ Dépendances (uv) — torch CPU seulement (évite 3 Go de CUDA inutile)"
  uv pip install --python .venv/bin/python torch --index-url https://download.pytorch.org/whl/cpu \
    || jaune "⚠ download.pytorch.org injoignable : torch viendra de PyPI (avec CUDA, ~4 Go de plus, inutilisé)"
  uv pip install --python .venv/bin/python -r requirements.txt
else
  PY="$(command -v python3.12 || command -v python3.11 || command -v python3)"
  "$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)' || { echo "Python ≥ 3.10 requis (ou installe uv : curl -LsSf https://astral.sh/uv/install.sh | sh)"; exit 1; }
  [ -x .venv/bin/python ] || "$PY" -m venv .venv || { echo "Installe python3-venv : sudo apt install python3-venv"; exit 1; }
  vert "→ Dépendances (pip) — torch CPU seulement"
  .venv/bin/pip install -q --upgrade pip
  .venv/bin/pip install -q torch --index-url https://download.pytorch.org/whl/cpu \
    || jaune "⚠ download.pytorch.org injoignable : torch viendra de PyPI (avec CUDA, ~4 Go de plus, inutilisé)"
  .venv/bin/pip install -q -r requirements.txt
fi

# 2. Voix de secours Piper (60 Mo)
mkdir -p modeles
if [ ! -f modeles/fr_FR-tom-medium.onnx ]; then
  vert "→ Voix de secours Piper (fr_FR tom)"
  B=https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/tom/medium
  curl -fsSL -o modeles/fr_FR-tom-medium.onnx "$B/fr_FR-tom-medium.onnx"
  curl -fsSL -o modeles/fr_FR-tom-medium.onnx.json "$B/fr_FR-tom-medium.onnx.json"
fi

# 3. Téléchargement des modèles (Canary ~1 Go, Pocket TTS ~450 Mo) et essai à blanc
vert "→ Téléchargement et essai des modèles (quelques minutes la première fois)"
.venv/bin/python - <<'PY'
import onnx_asr, numpy as np
m = onnx_asr.load_model("nemo-canary-1b-v2", quantization="int8"); onnx_asr.load_vad("silero")
print("  transcription OK :", repr(m.recognize(np.zeros(16000, dtype=np.float32), sample_rate=16000, language="fr")))
from pocket_tts import TTSModel
t = TTSModel.load_model(language="french"); s = t.get_state_for_audio_prompt("estelle")
n = sum(len(x) for x in t.generate_audio_stream(s, "Bonjour."))
print(f"  synthèse OK : {n/t.sample_rate:.1f} s d'audio")
PY

# 4. Réglages
[ -f voix.env ] || cat > voix.env <<'ENV'
# Réglages de la voix de Merlin (relancer : systemctl --user restart merlin-voix)
# Voix : estelle (défaut), marius, jean, javert, cosette, fantine, charles, paul, eponine, azelma, piper
VOIX_DEFAUT=estelle
# Cœurs utilisés (4 par défaut)
#VOIX_FILS=4
ENV

# 5. Service
mkdir -p "$HOME/.config/systemd/user"
sed "s#%h/merlin-atelier#$(dirname "$ICI")#g" merlin-voix.service > "$HOME/.config/systemd/user/merlin-voix.service"
systemctl --user daemon-reload
systemctl --user enable --now merlin-voix
systemctl --user restart merlin-voix
vert "→ Service merlin-voix démarré (journal : journalctl --user -u merlin-voix -f)"
printf '  attente du démarrage'
for _ in $(seq 60); do curl -sf http://127.0.0.1:8662/sante >/dev/null && break; printf '.'; sleep 2; done; echo
if curl -sf http://127.0.0.1:8662/sante; then echo; vert "✓ Voix prête sur http://127.0.0.1:8662"
else jaune "⚠ La voix ne répond pas encore : journalctl --user -u merlin-voix -n 50"; fi

# 6. Brancher l'Atelier
ENVF="$(dirname "$ICI")/.env"
if [ -f "$ENVF" ] && ! grep -q '^VOIX_URL=' "$ENVF"; then
  echo 'VOIX_URL=http://127.0.0.1:8662' >> "$ENVF"
  systemctl --user restart merlin-atelier 2>/dev/null || true
  vert "→ VOIX_URL ajouté à l'Atelier, qui a été relancé"
fi
command -v ffmpeg >/dev/null || jaune "(facultatif) sudo apt install ffmpeg : pour les messages vocaux Telegram (ogg/mp3) via Hermes"
