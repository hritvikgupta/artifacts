# The craft engines, as Artifacts builds them

The document, sheet and slides editors are WordCraft, GridCraft and DeckCraft by storytold
(MIT OR Apache-2.0; each folder keeps its own `LICENSE-MIT` and `LICENSE-APACHE`). These are their
sources with the changes Artifacts needs, so `word/`, `grid/` and `deck/` build from this repo alone.

| Folder | From | Started at | Our changes |
|---|---|---|---|
| `wordcraft` | https://github.com/storytold/wordcraft | `92e0e67f` (branch agent-first) | agent swarm, collapsible ribbon (`strip_buttons`, peek), agent layout harness |
| `gridcraft` | https://github.com/storytold/gridcraft | `d8c5f588` | agent swarm (green), collapsible ribbon, quiet look (`theme::set_quiet_look`), host fonts (`theme::set_host_face`), no Review, View or Automate tab (`ribbon::TABS`) |
| `deckcraft` | https://github.com/storytold/deckcraft | `88c2ceff` | agent swarm (orange), collapsible ribbon, no Review or View tab (`ribbon::TABS`) |

The documents' Review and View tabs are hidden by the wrapper (`word/web/src/lib.rs`, `SHOWN_TABS`). The
upstream UI tests that open the removed tabs were not changed.

The built WebAssembly is committed in `web/src/vendor` and `server/vendor`, so the server never needs
these sources: `deploy.sh` and `.dockerignore` leave `crafts/` out. To take a newer upstream version,
copy it over the folder and apply the changes above again, then run `word/build.sh`, `grid/build.sh`
or `deck/build.sh`.
