#!/bin/zsh
# Double-click to publish the site to Vercel (the live site).
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || source "$HOME/.nvm/nvm.sh" 2>/dev/null
if ! command -v node >/dev/null; then
  echo "Não encontrei o Node neste computador. Peça ajuda ao Claude."
  read -k1
  exit 1
fi
node tools/publish.mjs
echo
echo "Pode fechar esta janela."
read -k1
