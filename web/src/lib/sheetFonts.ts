/**
 * The faces GridCraft draws sheets with: Inter for its ribbon and bars (the rest of Artifacts is in
 * Inter) and Carlito for cells (Calibri's metrics, so columns fit text as in Excel). A page has no
 * system fonts for it; these are craft-fonts' open faces Artifacts already serves at /deck-fonts.
 */
const SHEET_FACES: Array<[role: string, file: string]> = [
  ['ui', 'inter/Inter-Regular.ttf'],
  ['ui-bold', 'inter/Inter-SemiBold.ttf'],
  ['cell', 'carlito/Carlito-Regular.ttf'],
  ['cell-bold', 'carlito/Carlito-Bold.ttf'],
  ['cell-italic', 'carlito/Carlito-Italic.ttf'],
  ['cell-bold-italic', 'carlito/Carlito-BoldItalic.ttf'],
]

let files: Promise<Array<readonly [string, Uint8Array] | null>> | null = null

/** The font files, fetched once per page. A face that does not load is left out (GridCraft falls back). */
export const fetchSheetFonts = () =>
  (files ??= Promise.all(
    SHEET_FACES.map(([role, file]) =>
      fetch(`/deck-fonts/${file}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
        .then((b) => [role, new Uint8Array(b)] as const)
        .catch((err) => {
          console.warn('sheet font not loaded:', err)
          return null
        }),
    ),
  ))

/** Hands GridCraft its fonts (`GridSheet.addFont`); call it before starting a sheet. */
export async function addSheetFonts(addFont: (role: string, bytes: Uint8Array) => boolean) {
  for (const face of await fetchSheetFonts()) if (face && !addFont(face[0], face[1])) console.warn(`sheet font refused: ${face[0]}`)
}
