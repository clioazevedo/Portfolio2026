#!/bin/zsh
# Double-click to open the site with editing switched on.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || source "$HOME/.nvm/nvm.sh" 2>/dev/null
if ! command -v node >/dev/null; then
  echo "Não encontrei o Node neste computador. Peça ajuda ao Claude."
  read -k1
  exit 1
fi
exec node tools/edit-server.mjs
