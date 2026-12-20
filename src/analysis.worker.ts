import { analyze } from './analysis'
self.onmessage = ({ data: { score, mapping } }) => {
  try {
    self.postMessage(analyze(score, mapping))
  } catch {
    self.postMessage({
      error: 'Could not analyze this arrangement. Your MIDI is still available in the library.',
    })
  }
}
