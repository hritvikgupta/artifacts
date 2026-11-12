# Fonts for DeckCraft in Folio

The Latin presentation fonts of craft-fonts (https://github.com/storytold/craft-fonts, rev aced4137),
copied with their licences (all SIL Open Font License 1.1, each family's `OFL.txt` beside it).
`fonts.json` lists every face: family, style, file, licence and where craft-fonts took it from.
Source Sans 3 and Source Serif 4 are left out, as DeckCraft leaves them out (its asset policy).
Inter Variable (Inter's variable font, regular and italic, from the Inter 4.1 release by rsms) is added
beside Inter: decks whose text names that family draw in it instead of a stand-in.

They are what slides are drawn with, on the server (render_slides, PDF export) and in the page:
Liberation Sans, Serif and Mono, Carlito and Caladea have the same metrics as Arial, Times New Roman,
Courier New, Calibri and Cambria, so a deck made in PowerPoint breaks its lines in the same places.
`deck/build.sh` copies them to `server/vendor/deck/fonts` and `web/public/deck-fonts`.

Sheets use them too: GridCraft draws its ribbon and bars in Inter and its cells in Carlito
(`web/src/components/space/SheetView.tsx` hands the faces over, as a page has no system fonts).
