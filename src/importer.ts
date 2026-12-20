import { Midi } from '@tonejs/midi'
import type { Bar, NoteEvent, Score } from './model'
import { lower } from './engine'
export function decode(bytes: Uint8Array) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  if (
    bytes.length < 14 ||
    header.getUint32(0) !== 0x4d546864 ||
    header.getUint16(8) > 1 ||
    header.getInt16(12) <= 0
  )
    throw Error('Choose a format 0 or 1 MIDI file with musical tick timing.')
  const m = new Midi(bytes)
  const h = m.header
  if (!(m.duration > 0) || m.duration > 60 * 60 * 4)
    throw Error('No playable music or file exceeds four hours.')
  const bars: Bar[] = []
  const tempos = h.tempos.map((e) => ({ t: h.ticksToSeconds(e.ticks), bpm: e.bpm }))
  if (tempos[0]?.t !== 0) tempos.unshift({ t: 0, bpm: 120 })
  if (tempos.some((e) => !isFinite(e.bpm))) throw Error('Invalid tempo')
  const durationTicks = m.durationTicks
  let tick = 0,
    i = 0,
    beats = 4,
    unit = 4
  while (tick < durationTicks) {
    while (h.timeSignatures[i]?.ticks <= tick) [beats, unit] = h.timeSignatures[i++].timeSignature
    if (!beats || beats > 64 || unit > 64 || !unit || bars.length > 20000)
      throw Error('Unsupported meter or too many measures.')
    const step = (h.ppq * 4) / unit
    const next = Math.min(tick + step * beats, h.timeSignatures[i]?.ticks ?? Infinity)
    bars.push({
      t: h.ticksToSeconds(tick),
      end: h.ticksToSeconds(next),
      beats,
      unit,
      pulse: Array.from({ length: beats }, (_, j) => tick + j * step)
        .filter((x) => x < next)
        .map((x) => h.ticksToSeconds(x)),
    })
    tick = next
  }
  const notes: NoteEvent[] = [],
    pedal: Score['pedal'] = []
  m.tracks.forEach((track, index) => {
    const occurrences = new Map<number, number>()
    let lastTick = -1
    for (const n of track.notes) {
      const t = n.time
      if (n.ticks !== lastTick) occurrences.clear()
      lastTick = n.ticks
      const occurrence = occurrences.get(n.midi) ?? 0
      occurrences.set(n.midi, occurrence + 1)
      notes.push({
        id: [index, n.ticks, n.midi, occurrence].join(':'),
        t,
        p: n.midi,
        v: n.velocity,
        d: n.duration,
        track: index,
        hand: n.midi >= 60 ? 'Right' : 'Left',
        bar: Math.max(0, lower(bars, t + 1e-7) - 1),
      })
    }
    for (const c of track.controlChanges[64] || [])
      pedal.push({ t: c.time, down: c.value >= 0.5, track: index })
  })
  if (!notes.length || !bars.length) throw Error('MIDI contains no playable notes.')
  const score: Score = {
    bars,
    tempos,
    pedal: pedal.sort((a, b) => a.t - b.t),
    notes: notes.sort((a, b) => a.t - b.t),
    tracks: m.tracks.map((t, i) => t.name || 'Track ' + (i + 1)),
  }
  const k = h.keySignatures[0]
  return {
    score,
    key: k ? k.key + ' ' + k.scale : 'Unknown',
    bpm: Math.round(tempos[0].bpm),
    length: bars.at(-1)!.end,
  }
}
