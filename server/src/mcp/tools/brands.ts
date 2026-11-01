/**
 * Brands (Settings › Brands): the company look a space's public pages and shared links wear. An agent
 * on its own key makes and changes its owner's brands and puts one on a space its owner owns.
 */
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { downloadPublic } from '../../assets/download.ts'
import {
  type Brand, type BrandImage, type BrandInput, brandImageType, brandView, createBrand, listBrands, MAX_BRAND_IMAGE, ownBrand,
  SOCIAL_NETWORKS, setBrandImage, setSpaceBrand, spaceBrand, updateBrand,
} from '../../brands.ts'
import { listSpaces, requireSpace, roleIn } from '../../spaces.ts'
import { PUBLIC_URL, run, spaceUrl, type ToolContext } from '../util.ts'

const link = z.object({ label: z.string().max(40), url: z.string().max(300) })
const color = z.string().max(20)
const colors = z.object({ page: color, surface: color, text: color, muted: color, border: color }).partial()

/** The brand's look, as the brand settings offer it; only what is given changes. */
const look = {
  website: z.string().max(300).optional().describe('The company’s site, e.g. "acme.com". The logo links here.'),
  tagline: z.string().max(160).optional().describe('Under the title on the cover, and in link previews.'),
  color: color.optional().describe('Main colour, #rrggbb.'),
  accent: color.optional().describe('Accent colour, #rrggbb; "" for none.'),
  theme: z.enum(['light', 'dark', 'auto']).optional().describe('The page: light, dark, or auto (light or dark as each visitor’s device is set).'),
  palette: z
    .object({ light: colors, dark: colors })
    .partial()
    .optional()
    .describe('The page’s own colours on a light and on a dark page, each #rrggbb or "" for Artifacts’ own: page (background), surface (header, cards), text, muted (secondary text), border (lines). Only the ones given change.'),
  heading_font: z.string().max(80).optional().describe('A Google Fonts family by its exact name, e.g. "Instrument Serif": titles, the cover and headings. "" for the default.'),
  body_font: z.string().max(80).optional().describe('A Google Fonts family by its exact name, e.g. "Inter": everything else on the page. "" for the default.'),
  header: z
    .object({
      style: z.enum(['plain', 'brand', 'dark']).describe('Header colour: plain (the page’s), brand (the main colour) or dark.'),
      logo_size: z.enum(['sm', 'md', 'lg']),
      show_title: z.boolean().describe('The item’s title beside the logo. With a cover, the title is on the cover instead.'),
      nav: z.array(link).max(4).describe('Up to four links beside the logo on wide screens.'),
      cta: link.nullable().describe('A button at the right of the header; null for none.'),
    })
    .partial()
    .optional()
    .describe('Only the parts given change.'),
  cover: z
    .object({
      show: z.boolean().describe('A band over the item with its title and the tagline.'),
      style: z.enum(['color', 'image']).describe('Its background: the main colour, or the cover picture.'),
    })
    .partial()
    .optional(),
  footer: z.string().max(300).optional().describe('The footer line, e.g. "© 2026 Acme Inc."'),
  links: z.array(link).max(6).optional().describe('Footer links, up to six.'),
  email: z.union([z.literal(''), z.email().max(200)]).optional().describe('Contact address in the footer.'),
  social: z.array(z.object({ network: z.enum(SOCIAL_NETWORKS), url: z.string().max(300) })).max(SOCIAL_NETWORKS.length).optional().describe('Social links in the footer.'),
  is_default: z.boolean().optional().describe('The brand new spaces wear.'),
}

const picture = z.object({
  url: z.string().url().optional().describe('A public address of the picture.'),
  base64: z.string().optional(),
  mime: z.string().optional().describe('With base64: image/png, image/jpeg, image/gif, image/webp, image/avif or image/svg+xml.'),
})
const PICTURES: Record<BrandImage, string> = {
  logo: 'Logo, on light backgrounds: a wide PNG or SVG.',
  logo_dark: 'Logo for dark backgrounds: a dark page or a coloured header.',
  icon: 'Icon: square, for the browser tab.',
  cover_image: 'Cover picture: wide, at least 1600 × 500, darkened behind the title (cover style "image").',
  share_image: 'Link preview picture: 1200 × 630, shown when the link is pasted into Slack, LinkedIn or X.',
}
const pictures = (clearable: boolean) => {
  const one = (k: BrandImage) => (clearable ? picture.nullable() : picture).optional().describe(PICTURES[k])
  return z
    .object({ logo: one('logo'), logo_dark: one('logo_dark'), icon: one('icon'), cover_image: one('cover_image'), share_image: one('share_image') })
    .optional()
    .describe(`The brand's pictures (up to ${MAX_BRAND_IMAGE / 1024 / 1024} MB each), each from a public url or base64 with mime.${clearable ? ' null removes one.' : ''}`)
}

type Picture = z.infer<typeof picture>
type Pictures = Partial<Record<BrandImage, Picture | null>>

/** A picture's bytes and type, fetched and checked before anything is saved. */
async function readPicture(which: BrandImage, p: Picture) {
  let file: { mime: string; bytes: Buffer }
  if (p.url) {
    try {
      const got = await downloadPublic(p.url, MAX_BRAND_IMAGE)
      file = { mime: got.type, bytes: Buffer.from(got.bytes) }
    } catch (e) {
      throw new HTTPException(400, { message: `${which}: ${(e as Error).message}` })
    }
  } else if (p.base64 && p.mime) file = { mime: p.mime, bytes: Buffer.from(p.base64, 'base64') }
  else throw new HTTPException(400, { message: `${which}: give url, or base64 with mime.` })
  brandImageType(file)
  return file
}

export function registerBrandTools({ server, actor }: ToolContext) {
  /** Whose brands these are: the agent's owner, on the agent's own key. */
  const owner = () => {
    if (actor.task) throw new HTTPException(403, { message: 'Brands are changed on an agent’s own key (fk_), not on a key for one @mention.' })
    return actor.user
  }

  const abs = (u: string | null) => (u ? `${PUBLIC_URL}${u}` : null)
  const out = (brand: Brand) => {
    const v = brandView(brand)
    return {
      brand_id: v.id,
      name: v.name,
      is_default: brand.is_default,
      website: v.website,
      tagline: v.tagline,
      color: v.color,
      accent: v.accent,
      theme: v.theme,
      palette: v.palette,
      heading_font: v.heading_font,
      body_font: v.body_font,
      header: v.header,
      cover: v.cover,
      footer: v.footer,
      links: v.links,
      email: v.email,
      social: v.social,
      logo: abs(v.logo),
      logo_dark: abs(v.logo_dark),
      icon: abs(v.icon),
      cover_image: abs(v.cover_image),
      share_image: abs(v.share_image),
      spaces: (listSpaces(actor) as Array<{ id: string; title: string; brand_id: string | null; updated_at: number }>)
        .filter((s) => s.brand_id === brand.id)
        .map((s) => ({ space_id: s.id, title: s.title, url: spaceUrl(s.id) })),
      settings_url: `${PUBLIC_URL}/settings`,
    }
  }

  /** Reads every picture first, so a bad one changes nothing; then saves them. */
  async function withPictures(save: () => Brand, given: Pictures | undefined) {
    const read = await Promise.all(
      Object.entries(given ?? {}).map(async ([which, p]) => [which as BrandImage, p ? await readPicture(which as BrandImage, p) : null] as const),
    )
    let brand = save()
    for (const [which, file] of read) brand = setBrandImage(brand, which, file)
    return brand
  }

  server.registerTool(
    'list_brands',
    {
      description:
        "Your owner's brands (Settings › Brands): each one's id, name, colours, fonts, header, cover, footer, pictures, and the spaces you are in that wear it. A person keeps several (their company, each client); the default one is what new spaces wear.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    run(() => listBrands(owner().id).map(out)),
  )

  server.registerTool(
    'create_brand',
    {
      description:
        "Make a brand for your owner: the company look public pages and shared links wear (logo, colours, fonts, header, cover, footer). Take the logo, colours and fonts from what the person gave you or from the company's own site (capture_page), never made up. Then set_space_brand to put it on a space. Your owner's first brand becomes their default, and their spaces without a brand wear it.",
      inputSchema: { name: z.string().min(1).max(80).describe('The company name.'), ...look, pictures: pictures(false) },
    },
    run(async ({ pictures: given, ...fields }: BrandInput & { name: string; pictures?: Pictures }) => {
      const userId = owner().id
      return out(await withPictures(() => createBrand(userId, fields), given))
    }),
  )

  server.registerTool(
    'update_brand',
    {
      description: "Change one of your owner's brands (list_brands gives the ids). Only what is given changes. Every space wearing it shows the change.",
      inputSchema: { brand_id: z.string(), name: z.string().min(1).max(80).optional(), ...look, pictures: pictures(true) },
    },
    run(async ({ brand_id, pictures: given, ...fields }: BrandInput & { brand_id: string; pictures?: Pictures }) => {
      const brand = ownBrand(brand_id, owner().id)
      return out(await withPictures(() => updateBrand(brand, fields), given))
    }),
  )

  server.registerTool(
    'set_space_brand',
    {
      description:
        "Put a space in one of your owner's brands, or none (brand_id null). Its published pages and shared links wear it. Only for a space your owner owns, where you have edit access.",
      inputSchema: { space_id: z.string(), brand_id: z.string().nullable() },
    },
    run(({ space_id, brand_id }: { space_id: string; brand_id: string | null }) => {
      const user = owner()
      const { space } = requireSpace(space_id, actor, 'edit')
      if (roleIn(space.id, user.id) !== 'owner') {
        throw new HTTPException(403, { message: `Only the space owner's agents can set its brand. ${actor.agent} belongs to someone else; the owner sets it in Artifacts.` })
      }
      setSpaceBrand(space.id, space.owner_id, brand_id)
      const brand = spaceBrand(space.id)
      return { space_id: space.id, title: space.title, url: spaceUrl(space.id), brand: brand ? out(brand) : null }
    }),
  )
}
