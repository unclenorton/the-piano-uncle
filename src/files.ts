import type { decode } from './importer'
import type { Piece, Song } from './model'
async function parse(bytes: Uint8Array) {
  return new Promise<ReturnType<typeof decode>>((resolve, reject) => {
    const worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' })
    const timeout = setTimeout(() => fail('File took too long to parse.'), 20000)
    function close() {
      worker.terminate()
      clearTimeout(timeout)
    }
    function fail(message: string) {
      close()
      reject(Error(message))
    }
    worker.onerror = () => fail('Could not parse MIDI file.')
    worker.onmessage = (e) => {
      close()
      if (e.data.error) reject(Error(e.data.error))
      else resolve(e.data)
    }
    worker.postMessage(bytes)
  })
}
export async function importFile(file: File) {
  if (!/\.midi?$/i.test(file.name) || file.size > 16777216)
    throw Error('Choose a .mid or .midi file under 16 MB.')
  const raw = await file.arrayBuffer(),
    bytes = new Uint8Array(raw)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
  const id = 'm-' + Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('')
  const { key, bpm, length } = await parse(bytes)
  const song: Song = {
    id,
    title: file.name.replace(/\.midi?$/i, ''),
    composer: 'Personal import',
    genre: 'Imported',
    level: 'Unrated',
    key,
    bpm,
    length,
    art: hash[0],
    skill: 'Sight-reading',
    source: file.name,
  }
  await window.piano.add(song, bytes)
  return song
}
export async function ready(piece: Piece) {
  return { ...piece, score: piece.score ?? (await parse(await window.piano.read(piece.id))).score }
}
