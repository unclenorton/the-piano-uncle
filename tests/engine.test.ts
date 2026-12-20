import { describe, test, expect } from 'vitest'
import { Midi } from '@tonejs/midi'
import { catalog, skills, manifest } from '../src/catalog'
import {
  Attempt,
  PlaybackClock,
  assign,
  countInInterval,
  pitchScore,
  timingScore,
  condition,
} from '../src/engine'
import { decode } from '../src/importer'
import type { PracticeSession } from '../src/model'

const settings: PracticeSession = {
  start: 0,
  end: 1,
  hand: 'Both',
  speed: 100,
  window: 150,
  tight: 60,
  mapping: '',
  mode: 'Perform',
}
function score(times: number[], pitches: number[]) {
  const m = new Midi(),
    track = m.addTrack()
  times.forEach((time, i) => track.addNote({ time, midi: pitches[i], duration: 0.08 }))
  return decode(m.toArray()).score
}
describe('attempt', () => {
  test('a unison across tracks requires one strike and preserves later repetitions', () => {
    const midi = new Midi()
    for (let i = 0; i < 2; i++) {
      const track = midi.addTrack()
      track.addNote({ midi: 60, time: 0, duration: 0.2 })
      track.addNote({ midi: 60, time: 0.5, duration: 0.2 })
    }
    const s = assign(decode(midi.toArray()).score, 'track:0')
    expect(s.notes).toHaveLength(4)
    for (const mode of ['Learn', 'Perform'] as const) {
      const a = new Attempt(s, { ...settings, mode })
      a.input(60, 0)
      if (mode === 'Learn') expect(a.next).toBe(0.5)
      a.input(60, 0.5)
      expect(pitchScore(a.finish('unison', 1, 1))).toBe(100)
    }
    for (const hand of ['Left', 'Right'] as const) {
      const a = new Attempt(s, { ...settings, hand })
      expect(a.notes.map((n) => n.hand)).toEqual([hand, hand])
    }
  })
  test('6/8 count-in matches a bar of eighth-note pulses at the chosen speed', () => {
    const midi = new Midi()
    midi.header.timeSignatures = [{ ticks: 0, timeSignature: [6, 8] }]
    midi.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 480 })
    const { score, bpm } = decode(midi.toArray())
    const bar = score.bars[0]
    expect(countInInterval(bar, bpm, 100)).toBe(bar.pulse[1] - bar.pulse[0])
    expect(countInInterval(bar, bpm, 50) * bar.beats).toBe(2 * bar.end)
  })
  test('imported notes outside A0–C8 remain in playback without blocking or penalizing practice', () => {
    const s = score([0, 0.25, 0.5, 0.75], [12, 21, 108, 109])
    for (const mode of ['Learn', 'Perform'] as const) {
      const attempt = new Attempt(s, { ...settings, mode })
      expect(attempt.next).toBe(0.25)
      expect(attempt.input(21, 0.25)).toBe(true)
      expect(attempt.input(108, 0.5)).toBe(true)
      if (mode === 'Learn') expect(attempt.next).toBe(Infinity)
      const result = attempt.finish('import', 1, 1)
      expect(result.expected).toBe(2)
      expect(pitchScore(result)).toBe(100)
    }
    expect(s.notes.map((n) => n.p)).toEqual([12, 21, 108, 109])
  })
  test('repeated attacks match once, nearest first, earlier on ties', () => {
    const a = new Attempt(score([0.25, 0.5], [60, 60]), settings)
    expect(a.input(60, 0.375)).toBe(true)
    expect(a.hits.has(a.notes[0])).toBe(true)
    a.input(60, 0.5)
    a.input(60, 0.5)
    a.input(61, 0.6)
    const r = a.finish('x', 1, 1)
    expect([r.correct, r.extra, r.late, pitchScore(r), timingScore(r)]).toEqual([2, 2, 1, 50, 50])
  })
  test('timing windows are inclusive and independent of playback speed', () => {
    const a = new Attempt(score([0, 0.25, 0.5, 0.75], [60, 61, 62, 63]), { ...settings, speed: 50 })
    a.input(60, 0.03)
    a.input(61, 0.175)
    a.input(62, 0.575)
    a.input(63, 0.826)
    const r = a.finish('x', 2, 1)
    expect([r.early, r.late, r.correct, r.extra, pitchScore(r), timingScore(r)]).toEqual([
      1, 1, 3, 1, 60, 33,
    ])
    expect(r.weak).toEqual([0])
    expect(condition(r)).not.toEqual(condition({ ...r, speed: 100 }))
  })
  test('learn waits for a full chord in arbitrary order and ignores timing', () => {
    const a = new Attempt(score([0, 0, 0, 0.5], [60, 64, 67, 60]), { ...settings, mode: 'Learn' })
    a.input(64, 0)
    a.input(60, 0)
    a.input(60, 0)
    expect(a.waiting.map((n) => n.p)).toEqual([67])
    a.input(67, 0)
    expect(a.next).toEqual(0.5)
    a.input(60, 0.5)
    expect(a.next).toBe(Infinity)
    const r = a.finish('x', 5, 1)
    expect([r.correct, r.extra, timingScore(r)]).toEqual([4, 1, null])
  })
  test('partial attempts omit future notes, range end is exclusive', () => {
    const a = new Attempt(score([0, 0.25, 0.5, 1], [60, 61, 62, 63]), settings)
    expect(a.finish('x', 1, 0.3, false).expected).toBe(2)
    expect(a.finish('x', 1, 1).expected).toBe(3)
    expect(timingScore(a.finish('x', 1, 1))).toBeNull()
  })
  test('assignment and hand filtering preserve note timestamps', () => {
    const s = score([0, 0], [55, 60])
    const a = new Attempt(assign(s, 'split:56'), { ...settings, hand: 'Right' })
    expect(a.notes.map((n) => n.p)).toEqual([60])
    expect(assign(s, 'track:0').notes.every((n) => n.hand === 'Right')).toBe(true)
  })
  test('clock remains reversible at changed speed over an hour', () => {
    const clock = new PlaybackClock()
    clock.start(22, 1.5, 75)
    expect(clock.at(3622)).toBe(2701.5)
    expect(clock.when(clock.at(3622))).toBe(3622)
  })
})
describe('content', () => {
  test.each([
    ['Ode to Joy', 32, 60],
    ['Für Elise', 126, 69],
    ['Gymnopédie No. 1', 78, 74],
    ['Minuet in G', 64, 67],
    ['Prelude in C Major', 35, 72],
    ['Brahms’ Lullaby', 17, 60],
    ['Morning Mood', 87, 28],
    ['Can-Can', 144, 74],
  ] as const)('%s includes both hands and its closing measure', (title, count, finalPitch) => {
    const piece = catalog.find((p) => p.title === title)!
    const { notes, bars } = piece.score!
    expect(bars).toHaveLength(count)
    expect(notes.some((n) => n.bar === count - 1 && n.p === finalPitch)).toBe(true)
    expect(notes.some((n) => n.hand === 'Right')).toBe(true)
    expect(notes.some((n) => n.hand === 'Left')).toBe(true)
    expect(manifest[piece.id].license).toMatch(/public domain|CC0/i)
  })
  test('Für Elise keeps the pickup, repeat and left-hand crossings', () => {
    const { bars, notes } = catalog.find((p) => p.title === 'Für Elise')!.score!
    expect(bars[0].end).toBeCloseTo(60 / 72 / 2)
    expect(bars[1]).toMatchObject({ beats: 3, unit: 8 })
    for (const bar of [1, 9, 104])
      expect(notes.filter((n) => n.bar === bar).map((n) => n.p)).toEqual([76, 75, 76, 71, 74, 72])
    expect(notes.some((n) => n.hand === 'Left' && n.p === 76)).toBe(true)
  })
  test('new Mutopia editions retain their source and public-domain credits', () => {
    const pieces = catalog.filter((piece) => manifest[piece.id].edition.startsWith('Mutopia ') &&
      /^Mutopia (69|76|77|74|794|203|2164|202|224|295|1778|204|206|219|221)$/.test(manifest[piece.id].edition))
    expect(pieces).toHaveLength(15)
    for (const piece of pieces) {
      expect(manifest[piece.id].license).toBe('Public domain')
      expect(piece.score!.notes.some((note) => note.hand === 'Right')).toBe(true)
      expect(piece.score!.notes.some((note) => note.hand === 'Left')).toBe(true)
    }
  })
  test('all catalog pieces are unique, playable, and scorable', () => {
    expect(new Set(catalog.map((s) => s.id)).size).toBe(43)
    for (const skill of skills)
      expect(catalog.filter((s) => s.goal && s.skill === skill)).toHaveLength(4)
    for (const piece of catalog) {
      expect(manifest[piece.id].composition).toBe(piece.title)
      const score = piece.score!
      expect(score.notes.length).toBeGreaterThan(0)
      const a = new Attempt(score, { ...settings, end: piece.length })
      for (const n of score.notes) {
        expect(n.p).toBeGreaterThanOrEqual(21)
        expect(n.p).toBeLessThanOrEqual(108)
        expect(n.t + n.d).toBeLessThanOrEqual(piece.length + 0.001)
        a.input(n.p, n.t)
      }
      expect(pitchScore(a.finish(piece.id, 1, piece.length))).toBe(100)
    }
  })
  test('MIDI tempo changes, meter and pedal survive conversion', () => {
    const m = new Midi()
    m.header.tempos = [
      { ticks: 0, bpm: 120 },
      { ticks: 480, bpm: 60 },
    ]
    m.header.timeSignatures = [{ ticks: 0, timeSignature: [3, 4] }]
    m.header.update()
    m.addTrack()
      .addNote({ midi: 70, ticks: 1440, durationTicks: 480 })
      .addCC({ number: 64, ticks: 480, value: 1 })
    const { score: s } = decode(m.toArray())
    expect(s.bars).toHaveLength(2)
    expect(s.notes[0]).toMatchObject({ bar: 1, t: 2.5, d: 1 })
    expect(s.pedal[0]).toMatchObject({ t: 0.5, down: true })
  })
  test('unsupported and truncated MIDI headers fail', () => {
    expect(() => decode(new Uint8Array())).toThrow()
    const bytes = new Midi().toArray()
    bytes[9] = 2
    expect(() => decode(bytes)).toThrow()
    bytes[9] = 0
    bytes[12] = 255
    expect(() => decode(bytes)).toThrow()
  })
})
