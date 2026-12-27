/**
 * The manifest's store-style screenshots, taken from a running build:
 *   bun run scripts/capture-app-screenshots.ts http://localhost:3000
 */
import { chromium } from '@playwright/test'
import path from 'node:path'
import sharp from 'sharp'

const base = process.argv[2] ?? 'http://localhost:3000'
const OUT = path.join(import.meta.dirname, '..', 'public', 'pwa')

/** Each scenario and how long after its intro it looks its best. */
const NARROW = { 'border-chain': 1500, 'pin-landmark': 7000, 'individual-flag-pick': 3000 }
const WIDE = { 'border-chain': 1500, 'pin-landmark': 7000 }
const FORMS = {
  narrow: { viewport: { width: 412, height: 892 }, deviceScaleFactor: 2.625, scenarios: NARROW },
  wide: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, scenarios: WIDE },
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
})
for (const [form, { scenarios, ...screen }] of Object.entries(FORMS)) {
  await Promise.all(
    Object.entries(scenarios).map(async ([scenario, settle]) => {
      const context = await browser.newContext({
        ...screen,
        isMobile: form === 'narrow',
        hasTouch: form === 'narrow',
        serviceWorkers: 'block',
      })
      const page = await context.newPage()
      await page.goto(`${base}/test-views?scenario=${scenario}`)
      await page.addStyleTag({ content: '.controls { display: none !important }' })
      await page
        .getByText('Tap to continue')
        .click({ timeout: 8000 })
        .catch(() => undefined)
      await page.waitForTimeout(settle)
      await sharp(await page.screenshot())
        .webp({ quality: 88 })
        .toFile(path.join(OUT, `${scenario}-${form}.webp`))
      await context.close()
    })
  )
}
await browser.close()
