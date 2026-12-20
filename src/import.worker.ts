import { decode } from './importer'
self.onmessage = (e) => {
  try {
    self.postMessage(decode(e.data))
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Invalid MIDI file' })
  }
}
