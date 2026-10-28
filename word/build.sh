#!/usr/bin/env bash
# Builds Folio's WordCraft wrapper: the browser part into web/src/vendor/word and the server part
# into server/vendor/word. Needs the toolchain in rust-toolchain.toml and wasm-bindgen 0.2.129
# (the sheet wrapper's copy: ../grid/.tools/bin/wasm-bindgen). WordCraft's fonts are built into it.
set -euo pipefail
cd "$(dirname "$0")"
BINDGEN="../grid/.tools/bin/wasm-bindgen"
OUT=target/wasm32-unknown-unknown/release
cargo build --release --target wasm32-unknown-unknown -p folio-word-web -p folio-word-node
rm -rf ../web/src/vendor/word ../server/vendor/word
"$BINDGEN" --target web --out-dir ../web/src/vendor/word "$OUT/folio_word_web.wasm"
"$BINDGEN" --target nodejs --out-dir ../server/vendor/word "$OUT/folio_word_node.wasm"
# The server package is an ES module; wasm-bindgen's Node output is CommonJS.
echo '{ "type": "commonjs" }' > ../server/vendor/word/package.json
ls -la ../web/src/vendor/word ../server/vendor/word
