#!/usr/bin/env bash
# Builds Folio's DeckCraft wrapper: the browser part into web/src/vendor/deck and the server part
# into server/vendor/deck. Needs the toolchain in rust-toolchain.toml and wasm-bindgen 0.2.129
# (the sheet wrapper's copy: ../grid/.tools/bin/wasm-bindgen).
set -euo pipefail
cd "$(dirname "$0")"
BINDGEN="../grid/.tools/bin/wasm-bindgen"
OUT=target/wasm32-unknown-unknown/release
cargo build --release --target wasm32-unknown-unknown -p folio-deck-web -p folio-deck-node
rm -rf ../web/src/vendor/deck ../server/vendor/deck
"$BINDGEN" --target web --out-dir ../web/src/vendor/deck "$OUT/folio_deck_web.wasm"
"$BINDGEN" --target nodejs --out-dir ../server/vendor/deck "$OUT/folio_deck_node.wasm"
# The server package is an ES module; wasm-bindgen's Node output is CommonJS.
echo '{ "type": "commonjs" }' > ../server/vendor/deck/package.json
# The fonts slides are drawn with (fonts/README.md): read from disk by the server, fetched by the page.
cp -R fonts ../server/vendor/deck/fonts
rm -rf ../web/public/deck-fonts && cp -R fonts ../web/public/deck-fonts
ls -la ../web/src/vendor/deck ../server/vendor/deck
