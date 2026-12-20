import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Midi } from '@tonejs/midi'

test('native Web MIDI permission and automatic input routing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'uncle-test-'))
  const args = ['--user-data-dir=' + dir, '--mute-audio']
  const app = await electron.launch(
    process.env.PACKAGED
      ? { executablePath: process.env.PACKAGED, args }
      : { args: ['.', ...args] },
  )
  try {
    const page = await app.firstWindow()
    await expect(page.getByText('Music Library')).toBeVisible()
    if (process.env.MIDI_DEVICE)
      await expect(page.locator('.device strong')).toHaveText(process.env.MIDI_DEVICE)
    // Observe the app's real permission result, including on CI with no MIDI hardware.
    await page.addInitScript(() => {
      const request = navigator.requestMIDIAccess.bind(navigator)
      navigator.requestMIDIAccess = (options) => {
        const access = request(options)
        Object.assign(window, { appMidi: access })
        return access
      }
    })
    await page.reload()
    await page.getByText('Settings', { exact: true }).click()
    await page.getByRole('button', { name: 'Rescan MIDI' }).click()
    await expect(page.getByRole('status')).not.toContainText('Scanning')
    const ports = await page.evaluate(async () => {
      const access = await (window as Window & { appMidi?: Promise<MIDIAccess> }).appMidi!
      return {
        sysex: access.sysexEnabled,
        inputs: Array.from(access.inputs.values(), (p) => p.name || p.id),
        outputs: Array.from(access.outputs.values(), (p) => p.name || p.id),
      }
    })
    expect(ports.sysex).toBe(false)
    const input = page.getByRole('combobox', { name: 'Input', exact: true })
    await expect(input.locator('option')).toHaveText([
      'Automatic',
      'On-screen only',
      ...ports.inputs,
    ])
    if (ports.inputs.length) {
      await expect(page.locator('.device strong')).toHaveText(ports.inputs[0])
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const access = await (window as Window & { appMidi?: Promise<MIDIAccess> }).appMidi!
            return Array.from(access.inputs.values())[0]?.connection
          }),
        )
        .toBe('open')
    }
    if (process.env.MIDI_DEVICE) {
      expect(ports.inputs).toContain(process.env.MIDI_DEVICE)
      expect(ports.outputs).toContain(process.env.MIDI_DEVICE)
      await expect(page.locator('.device strong')).toHaveText(process.env.MIDI_DEVICE)
    }
  } finally {
    await app.close()
  }
})

test('MIDI playback tone and touch are saved per output and precede the first note', async ({}, info) => {
  const dir = await mkdtemp(join(tmpdir(), 'uncle-tones-'))
  const args = ['--user-data-dir=' + dir, '--mute-audio']
  const app = await electron.launch(
    process.env.PACKAGED
      ? { executablePath: process.env.PACKAGED, args }
      : { args: ['.', ...args] },
  )
  try {
    const page = await app.firstWindow()
    await page.addInitScript(() => {
      const messages: number[][] = []
      Object.assign(window, { messages })
      const outputs = new Map(
        ['Casio', 'Synth'].map((id) => [
          id,
          {
            name: id,
            id,
            state: 'connected',
            send: (message: number[]) => {
              messages.push(message)
            },
          },
        ]),
      )
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({ inputs: new Map(), outputs }),
      })
    })
    await page.reload()
    const settings = page.getByRole('button', { name: 'Settings', exact: true })
    await settings.click()
    const output = page.getByRole('combobox', { name: 'Playback', exact: true })
    const tone = page.getByLabel('Playback tone')
    const touch = page.getByLabel('Playback touch')
    await expect(tone).toHaveCount(0)
    await output.selectOption('Casio')
    await expect(tone).toHaveValue('')
    await tone.selectOption({ label: 'Grand Piano Mellow' })
    await touch.press('ArrowLeft')
    await touch.press('ArrowLeft')
    await expect(touch).toHaveValue('90')
    await page.getByText('Test sound', { exact: true }).click()
    const sent = () => page.evaluate(() => (window as Window & { messages?: number[][] }).messages!)
    await expect.poll(sent).toEqual([
      [176, 0, 0],
      [176, 32, 0],
      [192, 2],
      [144, 60, 91],
      [128, 60, 0],
    ])
    await output.selectOption('Synth')
    await expect(tone).toHaveValue('')
    await expect(touch).toHaveValue('100')
    await output.selectOption('Casio')
    await page.reload()
    await settings.click()
    await expect(tone).toHaveValue('2')
    await expect(touch).toHaveValue('90')
    await tone.selectOption({ label: 'Grand Piano Concert' })
    await page.screenshot({ scale: 'css', path: info.outputPath('midi-tone.png') })
    await page.getByText('Library', { exact: true }).click()
    await page.getByText('Start practice').click()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect.poll(sent).toContainEqual([144, 64, 76])
    const messages = await sent()
    expect(messages.slice(0, 3)).toEqual([
      [176, 0, 0],
      [176, 32, 0],
      [192, 0],
    ])
    expect(messages.filter(([cmd]) => cmd === 192)).toEqual([[192, 0]])
  } finally {
    await app.close()
  }
})

test('offline practice and local library survive relaunch', async ({}, info) => {
  test.setTimeout(70000)
  const dir = await mkdtemp(join(tmpdir(), 'uncle-test-'))
  const errors: string[] = []
  async function boot() {
    const args = ['--user-data-dir=' + dir, '--mute-audio']
    const app = await electron.launch(
      process.env.PACKAGED
        ? { executablePath: process.env.PACKAGED, args }
        : { args: ['.', ...args] },
    )
    const page = await app.firstWindow()
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e)
    })
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text())
    })
    await expect(page.getByText('Music Library')).toBeVisible()
    expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('uncle-test-')
    return { app, page }
  }
  const { page, app } = await boot()
  try {
    await page.screenshot({ scale: 'css', path: info.outputPath('library.png') })
    await page.getByLabel('Favorite Ode to Joy').click()
    await page.getByText('Start practice').click()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    await expect(page.locator('.timeline input')).not.toHaveValue('0')
    await page.getByText('Sheet music').click()
    await expect(page.locator('.score svg')).toBeVisible()
    await page.screenshot({ scale: 'css', path: info.outputPath('score.png') })
    await page.getByText('Falling keys').click()
    await page.screenshot({ scale: 'css', path: info.outputPath('practice.png') })
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    await page.getByText('Exercises').click()
    await expect(page.locator('.item')).toHaveCount(20)
    await page.getByText('Library', { exact: true }).click()
    const midi = new Midi()
    midi.addTrack().addNote({ midi: 60, time: 0, duration: 0.3 })
    await page.locator('input[type=file]').setInputFiles({
      name: 'Chime.mid',
      mimeType: 'audio/midi',
      buffer: Buffer.from(midi.toArray()),
    })
    await expect(page.locator('.item')).toContainText('Chime')
  } finally {
    await app.close()
  }
  const again = await boot()
  try {
    const p = again.page
    await expect(p.locator('.item')).toHaveCount(24)
    await p.getByText('Favorites').click()
    await expect(p.locator('.item')).toContainText('Ode to Joy')
    await p.getByText('Progress').click()
    await expect(p.locator('.session')).toContainText('Ode to Joy')
    await p.getByText('Library', { exact: true }).click()
    await p.getByText('Chime', { exact: true }).click()
    await p.getByText('Learn', { exact: true }).click()
    await expect(p.locator('.status')).toContainText('Start with C4')
    const canvas = p.locator('canvas')
    const box = (await canvas.boundingBox())!
    await canvas.click({ position: { x: (box.width * 23.5) / 52, y: box.height - 12 } })
    await expect(p.locator('.review')).toContainText('1 / 1')
    expect(errors).toEqual([])
  } finally {
    await again.app.close()
  }
})

test('backup, restore, simulated MIDI input and interrupted practice', async () => {
  test.setTimeout(60000)
  const dir = await mkdtemp(join(tmpdir(), 'uncle-test-'))
  const args = ['--user-data-dir=' + dir, '--mute-audio']
  const app = await electron.launch(
    process.env.PACKAGED
      ? { executablePath: process.env.PACKAGED, args }
      : { args: ['.', ...args] },
  )
  try {
    const page = await app.firstWindow()
    await expect(page.getByText('Music Library')).toBeVisible()
    await app.evaluate(
      ({ dialog }, filePath) => {
        Object.assign(dialog, {
          showSaveDialog: async () => ({ filePath }),
          showOpenDialog: async () => ({ filePaths: [filePath] }),
          showMessageBox: async () => ({ response: 1 }),
        })
      },
      join(dir, 'backup.json'),
    )
    await page.getByLabel('Favorite Ode to Joy').click()
    await page.getByText('Settings', { exact: true }).click()
    await page.getByLabel('MIDI shortcuts').selectOption('on')
    await page.getByText('Back up', { exact: true }).click()
    await expect(page.getByText('Backup saved')).toBeVisible()
    await page.getByText('Library', { exact: true }).click()
    await page.getByLabel('Favorite Ode to Joy').click()
    await page.getByText('Settings', { exact: true }).click()
    await page.addInitScript(() => {
      const input = {
        name: 'Test piano',
        id: 'device',
        state: 'connected',
        onmidimessage: null as null | ((e: unknown) => void),
      }
      let scans = 0
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({
          inputs: scans++ === 0 ? new Map() : new Map([['device', input]]),
          outputs: new Map(),
        }),
      })
      window.addEventListener('test-note', (e) =>
        input.onmidimessage?.({
          data: new Uint8Array((e as CustomEvent).detail),
          timeStamp: performance.now(),
        }),
      )
    })
    await page.getByText('Restore', { exact: true }).click()
    await expect(page.getByText('Test piano')).toBeVisible()
    await page.getByText('Favorites').click()
    await expect(page.locator('.item')).toHaveCount(1)
    await page.locator('.title').click()
    const strike = (...keys: number[]) =>
      page.evaluate((keys) => {
        for (const p of keys)
          for (const cmd of [144, 128])
            window.dispatchEvent(new CustomEvent('test-note', { detail: [cmd, p, 64] }))
      }, keys)
    await strike(64)
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
    await page.getByText('Learn', { exact: true }).click()
    await expect(page.locator('.status')).toContainText('Start with E4 + C3')
    await strike(24)
    await expect(page.locator('.deck')).toContainText('Bar 2 / 32')
    await strike(23)
    await expect(page.locator('.deck')).toContainText('Bar 1 / 32')
    await strike(48, 64)
    await expect(page.locator('.status')).toContainText('2 correct · 0 extra')
    await expect(page.locator('.status')).toContainText('Play E4')
    await strike(21)
    await expect(page.locator('.status')).toContainText('Resume with E4')
    await strike(64)
    await expect(page.locator('.status')).toContainText('3 correct · 0 extra')
    await strike(22)
    await expect(page.locator('.status')).toContainText('Start with E4 + C3')
    await strike(58, 48, 64)
    await expect(page.locator('.status')).toContainText('2 correct · 1 extra')
    await expect(page.locator('.status')).toContainText('Play E4')
    await page.reload()
    await expect(page.getByText('Resume', { exact: true })).toBeVisible()
    await page.getByText('Progress').click()
    await expect(page.locator('.session')).toHaveCount(2)
    await expect(page.locator('.session')).toContainText(['Partial', 'Partial'])
    await page.getByText('Library', { exact: true }).click()
    await expect(page.getByText('Test piano')).toBeVisible()
    const low = new Midi()
    low.addTrack().addNote({ midi: 21, time: 0, duration: 1 })
    await page.locator('input[type=file]').setInputFiles({
      name: 'Bass.mid',
      mimeType: 'audio/midi',
      buffer: Buffer.from(low.toArray()),
    })
    await page.locator('.item .title').click()
    await page.getByText('Perform', { exact: true }).click()
    await strike(21)
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
    await page.getByText('Learn', { exact: true }).click()
    await expect(page.locator('.status')).toContainText('Shortcuts off for this piece')
    await strike(21)
    await expect(page.locator('.status')).toContainText('1 correct · 0 extra')
  } finally {
    await app.close()
  }
})

test('dense MIDI playback and transport controls', async () => {
  test.setTimeout(45000)
  const dir = await mkdtemp(join(tmpdir(), 'uncle-test-'))
  const args = ['--user-data-dir=' + dir, '--mute-audio']
  const app = await electron.launch(
    process.env.PACKAGED
      ? { executablePath: process.env.PACKAGED, args }
      : { args: ['.', ...args] },
  )
  try {
    const page = await app.firstWindow()
    await expect(page.getByText('Music Library')).toBeVisible()
    const m = new Midi()
    const track = m.addTrack()
    for (let i = 0; i < 1024; i++)
      for (const p of [36, 48, 60, 64, 67, 72]) {
        track.addNote({ time: i * 0.125, duration: 0.12, midi: p + (i % 4), velocity: 0.3 })
      }
    const start = Date.now()
    await page.locator('input[type=file]').setInputFiles({
      name: 'Dense.mid',
      mimeType: 'audio/midi',
      buffer: Buffer.from(m.toArray()),
    })
    await page.locator('.item .title').click()
    await page.getByLabel('Speed').selectOption('80')
    await page.getByLabel('Last measure').selectOption('3')
    await page.getByText('Count-in').click()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(page.locator('.timeline input')).not.toHaveValue('0')
    const elapsed = Date.now() - start
    const fps = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let first = 0,
            frames = 0
          function tick(ms: number) {
            if (!first) first = ms
            if (ms - first >= 1800) resolve(Math.round((frames * 1000) / (ms - first)))
            else {
              frames++
              requestAnimationFrame(tick)
            }
          }
          requestAnimationFrame(tick)
        }),
    )
    console.log(
      '6144 notes, import to play with control changes (ms)',
      elapsed,
      'animation frames/sec',
      fps,
    )
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await page.getByText('Sheet music').click()
    await expect(page.locator('.score svg')).toBeVisible()
    await expect(page.getByLabel('Speed')).toHaveValue('80')
    await expect(page.getByLabel('Last measure')).toHaveValue('3')
  } finally {
    await app.close()
  }
})
