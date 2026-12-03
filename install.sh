#!/usr/bin/env bash
# Installation de l'Atelier de Merlin sur le serveur (sous l'utilisateur qui fait tourner Hermes).
# Idempotent : relançable sans danger. Ne modifie PAS ta configuration Hermes : il t'affiche quoi ajouter.
set -euo pipefail
cd "$(dirname "$0")"
ICI="$(pwd)"

vert() { printf '\033[32m%s\033[0m\n' "$*"; }
jaune() { printf '\033[33m%s\033[0m\n' "$*"; }

# 0. Le grimoire doit être à sa place
if [ ! -d "$HOME/grimoire/notions" ]; then
  jaune "⚠ ~/grimoire n'existe pas encore. Copie-le : cp -r ~/merlin/grimoire ~/grimoire"
fi

# 1. Node ≥ 22.9
if ! command -v node >/dev/null; then echo "Node introuvable : installe Node 22 LTS (https://nodejs.org ou nvm)."; exit 1; fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=9)?0:1)'; then
  echo "Node $(node -v) trop ancien : il faut 22.9 ou plus."; exit 1
fi

# 2. Dépendances et build
vert "→ Installation des dépendances"
npm ci --no-audit --no-fund
vert "→ Construction"
npm run build

# 3. .env
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i "s#^GRIMOIRE_DIR=.*#GRIMOIRE_DIR=$HOME/grimoire#" .env
  # Le profil Hermes est le dossier qui contient config.yaml (pas ~/merlin, qui est la source du zip).
  H="$HOME/.hermes/profiles/merlin"
  if [ ! -f "$H/config.yaml" ]; then
    jaune "⚠ Aucun profil Hermes trouvé dans $H (pas de config.yaml)."
    jaune "  Fais d'abord les étapes 1-2 du LISEZMOI de Merlin (hermes profile create merlin…), puis corrige HERMES_HOME dans .env."
  fi
  sed -i "s#^HERMES_HOME=.*#HERMES_HOME=$H#" .env
  sed -i "s#^ATELIER_DATA_DIR=.*#ATELIER_DATA_DIR=$HOME/.local/share/merlin-atelier#" .env
  sed -i "s#^INTERNAL_TOKEN=.*#INTERNAL_TOKEN=$(openssl rand -hex 32)#" .env
  sed -i "s#^HERMES_API_KEY=.*#HERMES_API_KEY=$(openssl rand -hex 24)#" .env
  chmod 600 .env
  jaune "→ .env créé. À compléter : ORIGIN, CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD, ALLOWED_EMAILS."
else
  vert "→ .env existant conservé"
fi
# On LIT .env sans l'exécuter (pas de `source`) : une valeur avec espaces, $ ou guillemets
# est valide pour systemd mais casserait bash. Seules les variables utiles au script sont lues.
lire_env() {
  local v
  v="$(grep -E "^[[:space:]]*(export[[:space:]]+)?$1=" .env | tail -n 1 | cut -d= -f2-)" || true
  v="${v%$'\r'}"
  case "$v" in
    \"*\") v="${v#\"}"; v="${v%\"}" ;;
    \'*\') v="${v#\'}"; v="${v%\'}" ;;
  esac
  printf '%s' "$v"
}
HERMES_HOME="$(lire_env HERMES_HOME)"
HERMES_API_KEY="$(lire_env HERMES_API_KEY)"
INTERNAL_TOKEN="$(lire_env INTERNAL_TOKEN)"
INTERNAL_PORT="$(lire_env INTERNAL_PORT)"
PORT="$(lire_env PORT)"

# 4. Service systemd utilisateur
mkdir -p "$HOME/.config/systemd/user"
sed "s#%h/merlin-atelier#$ICI#g" deploy/merlin-atelier.service > "$HOME/.config/systemd/user/merlin-atelier.service"
systemctl --user daemon-reload
systemctl --user enable --now merlin-atelier
systemctl --user restart merlin-atelier
vert "→ Service merlin-atelier démarré (journal : journalctl --user -u merlin-atelier -f)"
if ! loginctl show-user "$USER" 2>/dev/null | grep -q 'Linger=yes'; then
  jaune "→ Pour qu'il tourne sans session ouverte : sudo loginctl enable-linger $USER"
fi

# 5. Le skill merlin-atelier dans le profil Hermes
if [ -d "$HERMES_HOME/skills" ]; then
  mkdir -p "$HERMES_HOME/skills/merlin"
  cp -r hermes/skills/merlin-atelier "$HERMES_HOME/skills/merlin/"
  vert "→ Skill merlin-atelier copié dans $HERMES_HOME/skills/merlin/"
fi

cat <<FIN

$(vert "Presque fini. Trois choses à faire à la main :")

1) Dans $HERMES_HOME/.env (passerelle Hermes, API locale) :
     API_SERVER_ENABLED=true
     API_SERVER_KEY=$HERMES_API_KEY
   puis : merlin gateway restart

2) Dans $HERMES_HOME/config.yaml, sous mcp_servers: (à côté de moodle) :
     atelier:
       command: "node"
       args: ["$ICI/dist/atelier-mcp.js"]
       env:
         ATELIER_INTERNAL_URL: "http://127.0.0.1:${INTERNAL_PORT:-8661}"
         ATELIER_INTERNAL_TOKEN: "$INTERNAL_TOKEN"
   Vérifie : merlin mcp test atelier   (11 outils)

3) Tunnel Cloudflare : nom d'hôte → http://127.0.0.1:${PORT:-8660}
   + une application Cloudflare Access sur ce nom d'hôte ; copie son « AUD tag » dans .env (CF_ACCESS_AUD),
   puis : systemctl --user restart merlin-atelier

4) (Conseillé) La voix de Merlin — dictée et conversation vocale, locales et gratuites :
     $ICI/voix/installer.sh

FIN
