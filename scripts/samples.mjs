// Offline subset of VCSL Kawai, CC0. This mapping uses C3 = MIDI 60.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
const commit = 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e'
for (let key = 24; key <= 108; key += 6) {
  const name = (key % 12 ? 'F%23' : 'C') + (Math.floor(key / 12) - 2)
  const file = 'public/piano/' + key + '.m4a'
  if (existsSync(file)) continue
  const url =
    'https://raw.githubusercontent.com/sgossner/VCSL/' +
    commit +
    '/Chordophones/Zithers/Grand%20Piano%2C%20Kawai/Sustains/GPiano_sus_' +
    name +
    '_v3_rr1_Player.wav'
  const wav = '/private/tmp/uncle-' + key + '.wav'
  execFileSync('curl', ['--retry', '3', '-fsSL', url, '-o', wav], { stdio: 'inherit' })
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '128000', wav, file], { stdio: 'inherit' })
  console.log(name, key)
}
