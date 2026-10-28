#!/usr/bin/env bash
# Builds Folio's GridCraft wrapper: the browser part into web/src/vendor/grid and the server part
# into server/vendor/grid. Needs the toolchain in rust-toolchain.toml and wasm-bindgen 0.2.129
# (cargo install wasm-bindgen-cli --version 0.2.129 --locked --root .tools).
set -euo pipefail
cd "$(dirname "$0")"
BINDGEN=".tools/bin/wasm-bindgen"
OUT=target/wasm32-unknown-unknown/release
cargo build --release --target wasm32-unknown-unknown -p folio-grid-web -p folio-grid-node
rm -rf ../web/src/vendor/grid ../server/vendor/grid
"$BINDGEN" --target web --out-dir ../web/src/vendor/grid "$OUT/folio_grid_web.wasm"
"$BINDGEN" --target nodejs --out-dir ../server/vendor/grid "$OUT/folio_grid_node.wasm"
# The server package is an ES module; wasm-bindgen's Node output is CommonJS.
echo '{ "type": "commonjs" }' > ../server/vendor/grid/package.json
ls -la ../web/src/vendor/grid ../server/vendor/grid
