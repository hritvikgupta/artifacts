/** The landing page's blue, and the lighter blues its dots and panels use. */
export const BLUE = '#3764e0'
export const BLUE_DEEP = '#1d3fae'
export const BLUE_SOFT = '#c3d2fa'
export const BLUE_TINT = '#eef2fd'

/**
 * The hero's look (after capy.ai's, measured there): condensed capitals for the heading, mono for words, a black 2px
 * frame with square corners, and buttons with a 1px black edge and a hard shadow down and to the left.
 * The fonts are classes from index.css (font-bebas, font-dmmono, font-display), so cn() keeps them beside a weight.
 */
export const head = 'font-bebas font-normal uppercase'
export const mono = 'font-dmmono'
/** The frame around the hero's picture. */
export const frame = 'border-2 border-black bg-white'
/** Buttons: dark (the main one) and light. */
const btnBase = `${mono} inline-flex items-center justify-center gap-2 rounded-lg border border-black px-3 pt-2 pb-[9px] text-base leading-4 whitespace-nowrap transition-transform active:translate-x-[-1px] active:translate-y-px [&_svg]:size-4`
export const btnDark = `${btnBase} bg-black text-white shadow-[-2px_2px_0_#888]`
export const btnLight = `${btnBase} bg-white text-black shadow-[-2px_2px_0_#000]`

/**
 * The sections' look: the hero's mono words and black edges, made our own. Headings in Rethink Sans, sentence case;
 * rounded frames with a hard black shadow down and to the right; our blue for what is picked and for small labels.
 */
export const h2 = 'font-display font-medium text-[2.25rem] leading-[1.04] tracking-[-0.04em] text-balance md:text-[2.75rem] lg:text-[3.25rem]'
export const lede = `${mono} text-base leading-[1.45] text-pretty text-black md:text-[17px]`
/** A panel's or card's title, and its words. */
export const h3 = 'font-display font-medium text-[1.6rem] leading-[1.08] tracking-[-0.035em] text-balance md:text-[2rem]'
export const h3Small = 'font-display font-medium text-[1.35rem] leading-[1.15] tracking-[-0.03em] text-balance lg:text-[1.5rem]'
export const body = `${mono} text-sm leading-5 text-pretty text-[#3d3d3d] md:text-[15px] md:leading-[1.45]`
/** A small label over a title: mono, in our blue. */
export const label = `${mono} text-[13px] text-[#3764e0]`
/** A card, and the frame around a picture of the app: rounded, black-edged, a hard shadow down and to the right. */
export const card = 'rounded-2xl border-2 border-black bg-white shadow-[5px_5px_0_#000]'
export const shotFrame = 'rounded-xl border-2 border-black bg-white shadow-[6px_6px_0_#000]'
/** A picked tab, and one not picked. */
export const tabOn = 'bg-[#3764e0] text-white'
export const tabOff = 'text-black hover:bg-[#eef2fd]'
