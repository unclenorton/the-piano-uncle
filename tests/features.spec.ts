import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { test, expect, _electron as electron, type Page } from '@playwright/test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Midi } from '@tonejs/midi'

async function boot(dir: string) {
  const args = ['--user-data-dir=' + dir, '--mute-audio']
  const app = await electron.launch(
    process.env.PACKAGED
      ? { executablePath: process.env.PACKAGED, args }
      : { args: ['.', ...args] },
  )
  const page = await app.firstWindow()
  await expect(page.getByText('Music Library')).toBeVisible()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1020, 690))
  return { app, page, errors }
}
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
test('sheet music fits the window and turns with a bar of overlap', async ({}, info) => {
  const { app, page, errors } = await boot(await mkdtemp(join(tmpdir(), 'uncle-sheet-')))
  const resize = (width: number) =>
    app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 850), width)
  const numbers = page.locator('.score svg text[y="25"]')
  try {
    await resize(1290)
    await button(page, 'Start practice').click()
    await button(page, 'Sheet music').click()
    await expect(page.locator('.score svg')).toBeVisible()
    await page.locator('.sheet').screenshot({ path: info.outputPath('six-bars.png'), scale: 'css' })
    await expect(numbers).toHaveText(['1', '2', '3', '4', '5', '6'])
    await resize(1100)
    await expect(numbers).toHaveText(['1', '2', '3', '4', '5'])
    await resize(1290)
    await expect(numbers).toHaveCount(6)
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
    await expect(numbers).toHaveText(['6', '7', '8', '9', '10', '11'])
    await page.keyboard.press('ArrowLeft')
    await expect(numbers).toHaveText(['1', '2', '3', '4', '5', '6'])
    const cursorInBar = () => page.locator('.score').evaluate((el) => {
      const highlight = getComputedStyle(el.firstElementChild!, '::before')
      const start = parseFloat(highlight.left)
      const cursor = parseFloat(getComputedStyle(el.lastElementChild!).left)
      return cursor >= start && cursor < start + parseFloat(highlight.width)
    })
    await expect.poll(cursorInBar).toBe(true)
    await page.getByLabel('First measure').selectOption('32')
    await expect(numbers).toHaveText(['27', '28', '29', '30', '31', '32'])
    await expect.poll(cursorInBar).toBe(true)
    await button(page, 'Library').click()
    await page.getByText('Prelude in C Major', { exact: true }).click()
    await button(page, 'Sheet music').click()
    await expect(page.locator('.score svg')).toBeVisible()
    await page.locator('.sheet').screenshot({ path: info.outputPath('prelude.png'), scale: 'css' })
    expect(await numbers.count()).toBeLessThan(6)
    expect(await numbers.count()).toBeGreaterThanOrEqual(3)
    expect(errors).toEqual([])
  } finally {
    await app.close()
  }
})

test('guided course, concealed prompts, MIDI and on-screen credit, passage links and persistence', async ({}, info) => {
  test.setTimeout(90000)
  const dir = await mkdtemp(join(tmpdir(), 'uncle-learning-'))
  const { app, page: p, errors } = await boot(dir)
  try {
    await p.addInitScript(() => {
      const input = {
        name: 'Lesson keys',
        id: 'keys',
        state: 'connected',
        onmidimessage: null as null | ((e: unknown) => void),
      }
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({ inputs: new Map([['keys', input]]), outputs: new Map() }),
      })
      window.addEventListener('lesson-note', (e) => {
        for (const cmd of [144, 128])
          input.onmidimessage?.({
            data: [cmd, (e as CustomEvent).detail, 64],
            timeStamp: performance.now(),
          })
      })
    })
    await p.reload()
    await button(p, 'Guided Learning').click()
    await expect(p.locator('.courseGrid button')).toHaveCount(32)
    await p.screenshot({ path: info.outputPath('course.png'), scale: 'css' })
    await button(p, 'Start learning').click()
    await button(p, 'D').click()
    await expect(p.getByRole('status')).toContainText('Try again')
    await button(p, 'C').click()
    await expect(p.getByRole('status')).toContainText('Correct')
    await p.screenshot({ path: info.outputPath('lesson.png'), scale: 'css' })
    await button(p, 'Play exercise').click()
    await button(p, 'Count-in').click()
    await button(p, 'Play').click()
    await expect(p.locator('.status')).toContainText('Play C4')
    await button(p, 'Lesson').click()
    await expect(p.locator('.learning')).toContainText('Passed')
    await expect(p.locator('.learning')).not.toContainText('Lesson complete')
    await button(p, 'Play exercise').click()
    await p.getByLabel('Speed').selectOption('150')
    await button(p, 'Play').click()
    await expect(p.locator('.status')).toContainText('Play C4')
    const playKey = (n: number) =>
      p.evaluate((n) => window.dispatchEvent(new CustomEvent('lesson-note', { detail: n })), n)
    await playKey(55)
    await expect(p.locator('.status')).toContainText('1 extra')
    const canvas = p.locator('canvas')
    const box = (await canvas.boundingBox())!
    await canvas.click({ position: { x: (box.width * 23.5) / 52, y: box.height - 12 } })
    for (const [name, n] of [
      ['D4', 62],
      ['E4', 64],
      ['D4', 62],
      ['C4', 60],
      ['D4', 62],
      ['C4', 60],
    ] as const) {
      await expect(p.locator('.status')).toContainText('Play ' + name)
      if (n === 64) {
        await p.getByLabel('Speed').selectOption('120')
        await expect(p.locator('.status')).toContainText('Play E4')
        await expect(p.locator('.status')).toContainText('2 correct')
      }
      await playKey(n)
    }
    await expect(p.locator('.review')).toContainText('Playing task complete')
    await p.locator('.review').getByText('Lesson', { exact: true }).click()
    await expect(p.getByText('Lesson complete', { exact: true })).toBeVisible()
    await button(p, 'All lessons').click()
    await expect(p.locator('.suggested')).toContainText('Loop bar 1')
    await button(p, 'Loop bar 1').click()
    await expect(p.getByLabel('Last measure')).toHaveValue('1')
    await button(p, 'Course').click()
    await p.locator('.courseGrid button').filter({ hasText: 'Interval qualities' }).click()
    await button(p, 'Play exercise').click()
    await button(p, 'Sheet music').click()
    // SMuFL natural after F sharp within the first measure.
    await expect(p.locator('.score svg')).toContainText('\uE261')
    await button(p, 'Lesson').click()
    await button(p, 'All lessons').click()
    await p.locator('.courseGrid button').filter({ hasText: 'Pitch direction' }).click()
    await expect(p.locator('.illustration')).toHaveCount(0)
    await expect(button(p, 'Up')).toBeDisabled()
    await button(p, 'Listen').click()
    await expect(button(p, 'Down')).toBeEnabled({ timeout: 6500 })
    await button(p, 'Down').click()
    await expect(p.locator('.illustration')).toBeVisible()
    await button(p, 'All lessons').click()
    await p.locator('.courseGrid button').filter({ hasText: 'Treble landmarks' }).click()
    await expect(p.locator('.score svg')).toBeVisible()
    await button(p, 'Play exercise').click()
    await expect(p.locator('.score svg')).toBeVisible()
    await expect(button(p, 'Note names')).not.toHaveClass(/chosen/)
    await button(p, 'Lesson').click()
    await p.reload()
    await button(p, 'Guided Learning').click()
    await expect(p.locator('.courseGrid button.done')).toHaveCount(1)
    await expect(p.locator('.feature h2')).toHaveText('Treble landmarks')
    const path = join(dir, 'course-backup.json')
    await app.evaluate(({ dialog }, filePath) => {
      Object.assign(dialog, {
        showSaveDialog: async () => ({ filePath }),
        showOpenDialog: async () => ({ filePaths: [filePath] }),
        showMessageBox: async () => ({ response: 1 }),
      })
    }, path)
    await button(p, 'Settings').click()
    await button(p, 'Back up').click()
    await expect(p.getByText('Backup saved')).toBeVisible()
    const backup = JSON.parse(await readFile(path, 'utf8'))
    expect(backup.data.lessons.keys).toEqual({ played: true, checked: true })
    const legacy = structuredClone(backup)
    delete legacy.data.lessons
    delete legacy.data.lastLesson
    delete legacy.data.settings.fingerNumbers
    delete legacy.data.settings.showTips
    await writeFile(path, JSON.stringify(legacy))
    await button(p, 'Restore').click()
    await expect(p.getByText('Music Library')).toBeVisible()
    await button(p, 'Guided Learning').click()
    await expect(p.locator('.courseGrid button.done')).toHaveCount(0)
    await writeFile(path, JSON.stringify(backup))
    await button(p, 'Settings').click()
    await button(p, 'Restore').click()
    await expect(p.getByText('Music Library')).toBeVisible()
    await button(p, 'Guided Learning').click()
    await expect(p.locator('.courseGrid button.done')).toHaveCount(1)
    expect(errors).toEqual([])
  } finally {
    await app.close()
  }
})

test('a delayed Smart Import saves the copy without interrupting a lesson', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'uncle-interrupted-import-'))
  const { app, page: p, errors } = await boot(dir)
  try {
    await p.evaluate(() => {
      const read = File.prototype.arrayBuffer
      File.prototype.arrayBuffer = async function () {
        await new Promise<void>((done) =>
          window.addEventListener('finish-import', () => done(), { once: true }),
        )
        return read.call(this)
      }
    })
    const midi = new Midi()
    midi.addTrack().addNote({ midi: 60, time: 0, duration: 1 })
    await p.locator('summary[aria-label="Import options"]').click()
    const picker = p.waitForEvent('filechooser')
    await button(p, 'Smart Import').click()
    await (
      await picker
    ).setFiles({ name: 'Slow.mid', mimeType: 'audio/midi', buffer: Buffer.from(midi.toArray()) })
    await button(p, 'Guided Learning').click()
    await button(p, 'Start learning').click()
    await button(p, 'Play exercise').click()
    await button(p, 'Count-in').click()
    await button(p, 'Play').click()
    await expect(p.locator('.status')).toContainText('Play C4')
    await p.evaluate(() => window.dispatchEvent(new Event('finish-import')))
    await expect
      .poll(() => p.evaluate(async () => (await window.piano.load()).imports.length))
      .toBe(1)
    const canvas = p.locator('canvas')
    const box = (await canvas.boundingBox())!
    await canvas.click({ position: { x: (box.width * 23.5) / 52, y: box.height - 12 } })
    await expect(p.locator('.status')).toContainText('Play D4')
    await button(p, 'Lesson').click()
    await button(p, 'Library').click()
    await expect(p.getByText('Slow', { exact: true })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await app.close()
  }
})

test('Smart Import, optional provider consent, review, custom edits and backup round trip', async ({}, info) => {
  test.setTimeout(100000)
  const dir = await mkdtemp(join(tmpdir(), 'uncle-smart-'))
  const file = join(dir, 'save.json')
  const requests: { url: string; body: string; auth?: string }[] = []
  let mode = 'ok'
  let failedRequestClosed = false
  const server = createServer(async (req, res) => {
    const buffers: Buffer[] = []
    for await (const chunk of req) buffers.push(chunk)
    const body = Buffer.concat(buffers).toString()
    requests.push({ url: req.url ?? '', body, auth: req.headers.authorization })
    if (mode === 'hold') return
    if (mode === 'error') {
      res.on('close', () => {
        failedRequestClosed = true
      })
      res.writeHead(503).write('busy')
      return
    }
    const reviews = JSON.parse(JSON.parse(body).messages[1].content).map(
      (p: { events: number[][]; lessons: string[] }) => ({
        choice: 0,
        bar: p.events[0][0],
        lesson: p.lessons[0],
        tip: 'Group the three notes.',
      }),
    )
    const content = mode === 'bad' ? 'not valid json' : JSON.stringify({ reviews })
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ choices: [{ message: { content } }] }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  const url = 'http://127.0.0.1:' + port + '/v1'
  const { app, page: p, errors } = await boot(dir)
  try {
    // Stub the OS key store and native dialogs exclusively in this temporary profile.
    await app.evaluate(({ dialog, safeStorage }, filePath) => {
      Object.assign(safeStorage, {
        isEncryptionAvailable: () => true,
        encryptString: (v: string) => Buffer.from(v.split('').reverse().join('')),
        decryptString: (v: Buffer) => v.toString().split('').reverse().join(''),
      })
      Object.assign(dialog, {
        showSaveDialog: async () => ({ filePath }),
        showOpenDialog: async () => ({ filePaths: [filePath] }),
        showMessageBox: async (options: { detail?: string }) => {
          Object.assign(globalThis, { detail: options.detail })
          return { response: Number(!!(globalThis as { consent?: boolean }).consent) }
        },
      })
    }, file)
    await button(p, 'Settings').click()
    await p.getByLabel('API base URL').fill(url)
    await p.getByLabel('Model', { exact: true }).fill('piano-test')
    await p.getByLabel('API key').fill('fake-secret')
    await button(p, 'Save AI settings').click()
    await expect(p.getByText(/AI settings saved/)).toBeVisible()
    await button(p, 'Library').click()
    const midi = new Midi()
    const t = midi.addTrack()
    t.name = 'Very private'
    midi.addTrack().addNote({ midi: 48, time: 0, duration: 1 })
    for (let i = 0; i < 3; i++) {
      for (const n of [48, 60, 64, 67]) t.addNote({ midi: n, time: i * 2, duration: 0.75 })
      t.addNote({ midi: 72, time: i * 2 + 1, duration: 0.5 })
    }
    await p.locator('summary[aria-label="Import options"]').click()
    const picker = p.waitForEvent('filechooser')
    await button(p, 'Smart Import').click()
    await (
      await picker
    ).setFiles({
      name: 'Unpublished.mid',
      mimeType: 'audio/midi',
      buffer: Buffer.from(midi.toArray()),
    })
    await expect(p.getByText('Measure review')).toBeVisible()
    await expect(p.locator('.digitRow select')).toHaveCount(5)
    await p.screenshot({ path: info.outputPath('review.png'), scale: 'css' })
    await button(p, 'Next measure').click()
    await expect(p.getByLabel('Review measure')).toHaveValue('1')
    await button(p, 'Listen').click()
    await button(p, 'Stop').click()
    await button(p, 'Previous measure').click()
    const firstFinger = p.locator('.digitRow select').first()
    await firstFinger.selectOption('4')
    await p.getByLabel('Practice note').fill('A private reminder')
    await button(p, 'Review with AI').click()
    await expect(p.getByText(/Review cancelled/)).toBeVisible()
    const detail = await app.evaluate(() => (globalThis as { detail?: string }).detail)
    expect(detail).toContain(url)
    expect(detail).toContain('piano-test')
    expect(detail).toContain('Measures · 1–2')
    expect(detail).toContain('charge')
    expect(requests).toHaveLength(0)
    await app.evaluate(() => {
      Object.assign(globalThis, { consent: true })
    })
    await button(p, 'Review with AI').click()
    await expect(p.getByText(/AI reviewed bars/)).toBeVisible()
    expect(requests).toHaveLength(1)
    expect(requests[0].url).toBe('/v1/chat/completions')
    expect(requests[0].auth).toBe('Bearer fake-secret')
    expect(requests[0].body).not.toMatch(/private|Unpublished|fake-secret|history|MThd/i)
    await expect(firstFinger).toHaveValue('4')
    await expect(p.getByLabel('Practice note')).toHaveValue('A private reminder')
    mode = 'bad'
    await button(p, 'Review with AI').click()
    await expect(p.getByText(/Could not get a valid review/)).toBeVisible()
    mode = 'error'
    await button(p, 'Review with AI').click()
    await expect(p.getByText(/503/)).toBeVisible()
    await expect.poll(() => failedRequestClosed).toBe(true)
    mode = 'hold'
    await button(p, 'Review with AI').click()
    await expect.poll(() => requests.length).toBe(4)
    await button(p, 'Cancel review').click()
    await expect(p.getByText(/Review cancelled/)).toBeVisible()
    await button(p, 'Reapply offline suggestions').click()
    await expect(firstFinger).toHaveValue('4')
    await expect(p.getByLabel('Practice note')).toHaveValue('A private reminder')
    await button(p, 'Save guidance').click()
    await p.getByText('Unpublished', { exact: true }).click()
    await expect(p.locator('.guideStrip')).toContainText('A private reminder')
    await expect(button(p, 'Fingering')).toHaveAttribute('aria-pressed', 'true')
    await p.screenshot({ path: info.outputPath('falling.png'), scale: 'css' })
    await button(p, 'Sheet music').click()
    await expect(p.locator('.score svg')).toBeVisible()
    await expect
      .poll(() =>
        p.locator('.sheet').evaluate((el) => {
          const outer = el.getBoundingClientRect()
          const svg = el.querySelector('svg')!.getBoundingClientRect()
          return (
            svg.top >= outer.top - 1 &&
            svg.bottom <= outer.bottom + 1 &&
            svg.width >= outer.width - 2
          )
        }),
      )
      .toBe(true)
    await p.screenshot({ path: info.outputPath('guided-score.png'), scale: 'css' })
    const numberCount = () => p.locator('.score svg text').count()
    const digits = await numberCount()
    expect(digits).toBeGreaterThan(10)
    await button(p, 'Fingering').click()
    await expect.poll(numberCount).toBeLessThan(digits)
    await expect(p.locator('.guideStrip')).toContainText('A private reminder')
    await button(p, 'Fingering').click()
    await button(p, 'Tips').click()
    await expect(p.locator('.guideStrip')).not.toContainText('A private reminder')
    await button(p, 'Tips').click()
    await p.getByTitle('Hand assignments').click()
    await p.getByLabel('Split key').selectOption('split:65')
    await expect(p.locator('.guideStrip')).toHaveCount(0)
    await p.getByLabel('Split key').selectOption('split:60')
    await expect(p.locator('.guideStrip')).toContainText('A private reminder')
    await button(p, 'Loop bar 1').click()
    await expect(p.getByLabel('Last measure')).toHaveValue('1')
    await button(p, 'Library').click()
    await button(p, 'Settings').click()
    await button(p, 'Back up').click()
    await expect(p.getByText('Backup saved')).toBeVisible()
    const contents = await readFile(file, 'utf8')
    expect(contents).not.toMatch(/fake-secret|piano-test|127\.0\.0\.1/)
    expect(contents).toContain('A private reminder')
    await button(p, 'Library').click()
    await p.getByTitle('Options for Unpublished').click()
    await button(p, 'Remove import').click()
    await button(p, 'Remove copy').click()
    await expect(p.locator('.item')).toHaveCount(23)
    await button(p, 'Settings').click()
    await button(p, 'Restore').click()
    await expect(p.getByText('Music Library')).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    server.closeAllConnections()
    server.close()
    await app.close()
  }
  const again = await boot(dir)
  try {
    await again.page.getByTitle('Options for Unpublished').click()
    await button(again.page, 'Smart Import').click()
    await expect(again.page.locator('.digitRow select').first()).toHaveValue('4')
    await expect(again.page.getByLabel('Practice note')).toHaveValue('A private reminder')
    await button(again.page, 'Discard changes').click()
    expect(again.errors).toEqual([])
  } finally {
    await again.app.close()
  }
})
