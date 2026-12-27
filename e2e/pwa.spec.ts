import { expect, test } from '@playwright/test'

const waitForWorker = () => navigator.serviceWorker.ready.then(() => true)

test('a room link unfurls as an invitation, and the harnesses stay unlisted', async ({
  request,
}) => {
  const room = await (await request.get('/room/beat-nose-month')).text()
  expect(room).toMatch(/property="og:title" content="You're invited to a game of Mondiale"/)
  expect(room).toMatch(/property="og:image" content="https:\/\/[^"]+\/social\/invite\.png"/)
  expect(room).toContain('name="robots" content="noindex"')
  expect((await request.get('/social/invite.png')).ok()).toBe(true)

  expect(await (await request.get('/')).text()).toContain('content="index, follow')
  expect(await (await request.get('/test-views')).text()).toContain('content="noindex"')
})

test('the browser finds the app installable', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(waitForWorker)
  const devtools = await page.context().newCDPSession(page)
  const { errors } = await devtools.send('Page.getAppManifest')
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors')
  // An incognito context can never install; every other complaint is ours.
  const ours = installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito')
  expect({ errors, ours }).toEqual({ errors: [], ours: [] })
})

test('one online visit is enough to open the atlas offline', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(waitForWorker)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)

  const missing: string[] = []
  page.on('requestfailed', failed => missing.push(new URL(failed.url()).pathname))

  await page.goto('/room/beat-nose-month')
  await expect(page.getByRole('heading', { name: "You're off the map" })).toBeVisible()

  await page.goto('/')
  await page.getByRole('link', { name: 'Explore the atlas' }).click()
  await expect(page).toHaveTitle('Atlas · Mondiale')
  await expect(page.locator('.atlas-map path').first()).toBeAttached()

  await page.reload()
  await expect(page.locator('.atlas-map path').first()).toBeAttached()
  const chunks = missing.filter(path => /^\/_nuxt\/(?!builds\/)/.test(path))
  expect(chunks).toEqual([])
})
