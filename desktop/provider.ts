import { dialog, safeStorage } from 'electron'
import type Sqlite from 'better-sqlite3'
import { z } from 'zod'
import { excerpts, type Excerpt } from '../src/guidance'
import { loopback, parseReviews, providerInput, type AIResult } from '../src/ai'

type Stored = { url: string; model: string; secret: Buffer | null }
const instructions = [
  'You coach a beginning pianist. Return one JSON object with a "reviews" array, one entry per input passage in order.',
  'Each entry must have exactly {"choice":0,"bar":0,"lesson":"...","tip":"..."}.',
  'Events are [zero-based bar, onset ms from passage start, MIDI pitch, duration ms, hand]. Each choice aligns finger numbers with the events. Null means unspecified.',
  'Select a zero-based choice index and one bar containing events from that passage. Use a lesson ID from its lessons list.',
  'In the tip, explain a difficult transition and one concrete practice technique in at most 45 words. Avoid bar numbers and avoid guessing finger numbers. No Markdown.',
].join(' ')

async function request(
  settings: Stored,
  passages: Excerpt[],
  signal: AbortSignal,
): Promise<AIResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (settings.secret)
    headers.Authorization = 'Bearer ' + safeStorage.decryptString(settings.secret)
  const res = await fetch(settings.url + '/chat/completions', {
    method: 'POST',
    headers,
    signal,
    redirect: 'error',
    body: JSON.stringify({
      model: settings.model,
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: JSON.stringify(passages) },
      ],
    }),
  })
  if (!res.ok || !res.body) {
    await res.body?.cancel()
    return { error: 'Provider returned HTTP ' + res.status + '. Check the settings or try later.' }
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.length
    if (length > 256 * 1024) {
      await reader.cancel()
      throw Error('Response too large')
    }
    chunks.push(value)
  }
  const envelope = z
    .object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) })
    .parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
  const content = JSON.parse(envelope.choices[0].message.content)
  return { reviews: parseReviews(content, passages) }
}

export function providerHandlers(db: Sqlite.Database) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS provider (id INTEGER PRIMARY KEY, url TEXT, model TEXT, secret BLOB)',
  )
  const read = () =>
    db.prepare('SELECT url,model,secret FROM provider WHERE id=1').get() as Stored | undefined
  let active: AbortController | undefined
  function aiSettings() {
    const s = read()
    if (s) return { url: s.url, model: s.model, hasKey: !!s.secret }
  }
  function cancelAI() {
    active?.abort()
  }
  function configureAI(input: unknown) {
    cancelAI()
    if (input === null) {
      db.exec('DELETE FROM provider')
      return
    }
    const parsed = providerInput.safeParse(input)
    if (!parsed.success) throw Error('Check the base URL and model.')
    const { url, model, key } = parsed.data
    const prev = read()
    // A saved credential may only be reused at the same normalized base URL.
    let secret = prev?.url === url ? prev.secret : null
    if (key) {
      if (!safeStorage.isEncryptionAvailable()) throw Error('Keychain is unavailable.')
      secret = safeStorage.encryptString(key)
    }
    if (!secret && !loopback(new URL(url))) throw Error('Enter a key for this provider.')
    db.prepare('INSERT OR REPLACE INTO provider VALUES (1,?,?,?)').run(url, model, secret)
    return aiSettings()
  }
  async function reviewAI(input: unknown): Promise<AIResult> {
    const settings = read()
    if (!settings) return { error: 'Configure a provider in Settings first.' }
    if (active) return { error: 'Another review is in progress.' }
    const parsed = excerpts.safeParse(input)
    if (!parsed.success) return { error: 'These passages cannot be reviewed.' }
    const passages = parsed.data
    const controller = (active = new AbortController())
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const bars = passages.map((p) =>
        p.start === p.end ? String(p.start + 1) : p.start + 1 + '–' + (p.end + 1),
      )
      const { response } = await dialog.showMessageBox({
        type: 'question',
        message: 'Send these passages for AI review?',
        detail: [
          settings.url,
          'Model · ' + settings.model,
          'Measures · ' + bars.join(', '),
          'This sends pitches, timing, hand assignments, suggested fingerings and lesson IDs for this piece. Your file, filename, edits and practice history stay local.',
          'Your provider may charge for this request.',
        ].join('\n\n'),
        buttons: ['Cancel', 'Send for review'],
        defaultId: 0,
        cancelId: 0,
      })
      if (response !== 1 || controller.signal.aborted) return { cancelled: true }
      timer = setTimeout(() => controller.abort('timeout'), 45000)
      return await request(settings, passages, controller.signal)
    } catch {
      if (controller.signal.reason === 'timeout') return { error: 'AI review timed out.' }
      if (controller.signal.aborted) return { cancelled: true }
      return { error: 'Could not get a valid review. Check the provider, model and connection.' }
    } finally {
      clearTimeout(timer)
      active = undefined
    }
  }
  return { aiSettings, configureAI, reviewAI, cancelAI }
}
