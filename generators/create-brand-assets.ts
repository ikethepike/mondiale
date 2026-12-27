import { chromium, type Page } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { MAP_PATHS, MAP_VIEWBOX } from '~~/data/map.gen'
import { PLAYER_COLORS } from '~~/data/palette'
import { DAY_CHROME } from '~~/lib/chrome-tint'
import { SITE_NAME, SOCIAL_CARD_SIZE, SOCIAL_CARDS } from '~~/lib/site'
import { MONOGRAM_PATH, wordmarkSvg } from '~~/lib/wordmark'

const ROOT = path.join(import.meta.dirname, '..')
const PUBLIC = path.join(ROOT, 'public')
const BLACK = 'hsl(0, 0%, 7.5%)'

const asset = (file: string) => readFile(path.join(ROOT, 'assets', file))
const fontFace = async (file: string, weight: string) =>
  `@font-face { font-family: Lusitana; font-weight: ${weight}; src: url(data:font/woff2;base64,${(await asset(`fonts/lusitana/${file}`)).toString('base64')}) }`

const FONTS = [
  await fontFace('Lusitana.woff2', 'normal'),
  await fontFace('Lusitana-Bold.woff2', 'bold'),
].join('\n')
const PAWN = (await asset('icons/pawn.svg')).toString()
const icon = async (name: string) =>
  (await asset(`icons/${name}.svg`)).toString().replace('viewbox', 'viewBox')

const shoot = async (
  page: Page,
  file: string,
  { width, height, transparent = false }: { width: number; height: number; transparent?: boolean },
  body: string,
  styles = ''
) => {
  await page.setViewportSize({ width, height })
  await page.setContent(`<!doctype html><style>
    ${FONTS}
    * { margin: 0; box-sizing: border-box }
    body { width: ${width}px; height: ${height}px; overflow: hidden; position: relative;
      font-family: Lusitana; color: ${BLACK}; background: ${transparent ? 'transparent' : DAY_CHROME} }
    ${styles}</style>${body}`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(PUBLIC, file), omitBackground: transparent })
}

const LAND_TINTS = [
  'hsl(197, 34%, 84%)',
  'hsl(170, 26%, 80%)',
  'hsl(32, 62%, 85%)',
  'hsl(197, 28%, 89%)',
  'hsl(12, 58%, 86%)',
]
const land = Object.values(MAP_PATHS as Record<string, string>)
  .map(
    (shape, index) => `<path d="${shape}" fill="${LAND_TINTS[(index * 7) % LAND_TINTS.length]}"/>`
  )
  .join('')

const PAWNS = [
  { left: 150, top: 226, height: 118, color: PLAYER_COLORS[1] },
  { left: 330, top: 490, height: 112, color: PLAYER_COLORS[2] },
  { left: 640, top: 490, height: 112, color: PLAYER_COLORS[10] },
  { left: 966, top: 196, height: 116, color: PLAYER_COLORS[4] },
  { left: 1064, top: 452, height: 134, color: PLAYER_COLORS[8] },
]
const pawns = PAWNS.map(
  ({ left, top, height, color }) =>
    `<div class="pawn" style="left:${left}px;top:${top}px;height:${height}px;color:${color}">${PAWN}</div>`
).join('')

const CARD_STYLES = `
  .map { position: absolute; left: -70px; top: -38px; width: 1340px }
  .map path { stroke: ${DAY_CHROME}; stroke-width: 1.4 }
  .pawn { position: absolute } .pawn svg { height: 100%; width: auto; display: block }
  .pane { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 640px;
    padding: 48px 56px 44px; text-align: center; background: ${DAY_CHROME};
    border: 2px solid ${BLACK}; border-bottom-width: 12px; border-radius: 36px 36px 0 0 }
  .pane svg { width: 100%; display: block }
  p { font-size: 33px; line-height: 1.3 }
  .mark + p { margin-top: 26px }
  h1 { font-size: 76px; line-height: 1.02; letter-spacing: -0.01em }
  h1 + p { margin: 18px 0 30px }
  .small { width: 230px; margin: auto }`

const card = (content: string) =>
  `<svg class="map" viewBox="${MAP_VIEWBOX}">${land}</svg>${pawns}<div class="pane">${content}</div>`

const monogram = (size: number, share: number, color: string = BLACK) => {
  const width = size * share
  return `<svg style="position:absolute;inset:0;margin:auto;width:${width}px" viewBox="0.6 1.5 37.7 35.6"><path fill="${color}" d="${MONOGRAM_PATH}"/></svg>`
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage()
await Promise.all(['social', 'pwa'].map(dir => mkdir(path.join(PUBLIC, dir), { recursive: true })))

await shoot(
  page,
  SOCIAL_CARDS.world.path,
  SOCIAL_CARD_SIZE,
  card(
    `<div class="mark">${wordmarkSvg(BLACK, SITE_NAME)}</div><p>Race your friends around the world</p>`
  ),
  CARD_STYLES
)
await shoot(
  page,
  SOCIAL_CARDS.invite.path,
  SOCIAL_CARD_SIZE,
  card(
    `<h1>You’re invited</h1><p>There’s a seat for you at the table</p><div class="small">${wordmarkSvg(BLACK, SITE_NAME)}</div>`
  ),
  CARD_STYLES
)

for (const size of [192, 512]) {
  // Launchers crop to a circle 80% of the icon wide, and the M must clear it.
  await shoot(page, `pwa/maskable-${size}.png`, { width: size, height: size }, monogram(size, 0.5))
}
await shoot(
  page,
  'pwa/monochrome-512.png',
  { width: 512, height: 512, transparent: true },
  monogram(512, 0.5, '#fff')
)

const GLOBE =
  '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4"><circle cx="32" cy="32" r="24"/><ellipse cx="32" cy="32" rx="10" ry="24"/><path d="M9 24h46M9 40h46"/></svg>'
const SHORTCUTS = { new: PAWN, join: await icon('invite'), atlas: GLOBE }
for (const [name, glyph] of Object.entries(SHORTCUTS)) {
  await shoot(
    page,
    `pwa/shortcut-${name}.png`,
    { width: 192, height: 192, transparent: true },
    `<div class="disc">${glyph}</div>`,
    `.disc { position: absolute; inset: 0; border-radius: 50%; background: ${DAY_CHROME}; display: grid; place-items: center }
     .disc svg { height: 104px; width: auto }`
  )
}

await browser.close()
