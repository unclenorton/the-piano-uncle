import { describe, test, expect } from 'vitest'
import { Midi } from '@tonejs/midi'
import { Attempt, assign } from '../src/engine'
import { catalog } from '../src/catalog'
import { concepts, lessonIds } from '../src/concepts'
import { completed, earnsCredit, lessons, nextLesson, suggestedPractice } from '../src/course'
import { initial, library, type PracticeResult } from '../src/model'
import { decode } from '../src/importer'
import { analyze, describeBar, barNotes } from '../src/analysis'
import { excerpts, fingerAt, guidance, tipAt } from '../src/guidance'
import { applyReviews, parseReviews, provider, reapplyOffline } from '../src/ai'

const opts = {
  mode: 'Learn',
  speed: 25,
  hand: 'Both',
  window: 150,
  tight: 60,
  start: 0,
  mapping: '',
} as const

describe('guided course', () => {
  test('32 original studies in stage order with playable demonstrations and related catalog entries', () => {
    expect(lessons.map((l) => l.id).sort()).toEqual([...lessonIds].sort())
    expect(new Set(lessons.map((l) => l.exercise.id)).size).toBe(32)
    expect(catalog).toHaveLength(43)
    for (const [i, l] of lessons.entries()) {
      expect(l.stage).toBe(Math.floor(i / 8))
      expect(l.topic).toBe(concepts[i % 8])
      expect(l.choices[l.answer]).toBeTruthy()
      expect(new Set(l.choices).size).toBe(3)
      expect(l.related[0].genre).toBe('Exercise')
      expect(l.related[1].genre).not.toBe('Exercise')
      expect(l.demo.notes.length).toBeGreaterThan(0)
      expect(l.exercise.score.notes.length).toBeGreaterThan(0)
      for (const score of [l.demo, l.exercise.score]) {
        const a = new Attempt(score, { ...opts, end: score.bars.at(-1)!.end })
        expect(a.notes).toHaveLength(score.notes.length)
        for (const n of a.notes) expect(a.input(n.p, n.t)).toBe(true)
        if (score === l.exercise.score)
          expect(earnsCredit(l, a.finish(l.exercise.id, 5, l.exercise.length))).toBe(true)
      }
    }
  })
  test('requires all assigned notes, full range and Learn, allows retries at any speed', () => {
    const l = lessons.find((l) => l.id === 'coordination')!
    const a = new Attempt(l.exercise.score, { ...opts, end: l.exercise.length })
    a.input(22, 0)
    for (const n of a.notes) a.input(n.p, n.t)
    const result = a.finish(l.exercise.id, 10, l.exercise.length)
    expect(result.extra).toBe(1)
    expect(earnsCredit(l, result)).toBe(true)
    for (const patch of [
      { complete: false },
      { start: 0.1 },
      { end: 1 },
      { mode: 'Listen' },
      { mode: 'Perform' },
      { correct: 0 },
      { expected: 2, correct: 2 },
      { id: 'x' },
    ] as Partial<PracticeResult>[])
      expect(earnsCredit(l, { ...result, ...patch })).toBe(false)
    expect(suggestedPractice([result], [l.exercise])?.lesson.id).toBe(l.id)
  })
  test('recommendations skip weak measures with no targets for the practiced hand', () => {
    const piece = catalog.find((p) => p.title === 'Gymnopédie No. 1')!
    const attempt = new Attempt(piece.score!, {
      ...opts,
      mode: 'Perform',
      hand: 'Right',
      end: piece.length,
    })
    attempt.input(72, 0)
    const result = attempt.finish(piece.id, 1, 0.1, false)
    expect(result.weak).toEqual([0])
    expect(suggestedPractice([result], [piece])).toBeUndefined()
    const first = attempt.notes[0].bar
    const suggestion = suggestedPractice([{ ...result, weak: [0, first] }], [piece])
    expect(suggestion?.bar).toBe(first)
    expect(suggestion?.lesson.id).toBe(describeBar(piece.score!, first, 'Right')?.lesson)
  })
  test('old profiles and independent progress flags support resume and completion', () => {
    const { lessons: old, ...data } = initial
    const profile = library.parse(data)
    expect(profile.lessons).toEqual({})
    expect(nextLesson(profile)?.id).toBe('keys')
    profile.lastLesson = 'echo'
    profile.lessons.echo = { checked: false, played: true }
    expect(nextLesson(profile)?.id).toBe('echo')
    expect(completed(profile, 'echo')).toBe(false)
    profile.lessons.echo.checked = true
    expect(completed(library.parse(profile), 'echo')).toBe(true)
    expect(nextLesson(profile)?.id).toBe('keys')
  })
})

function music(rows: number[][]) {
  const m = new Midi()
  const t = m.addTrack()
  rows.forEach((row, i) => row.forEach((p) => t.addNote({ midi: p, time: i * 0.5, duration: 0.5 })))
  return decode(m.toArray()).score
}
function digits(rows: number[][]) {
  const score = music(rows)
  const { guide } = analyze(score, '')
  return score.notes.map((n) => fingerAt(guide, n.id))
}
describe('Smart Import', () => {
  test('scales, triads, impossible chords, repetitions and both hands', () => {
    expect(digits([60, 62, 64, 65, 67, 69, 71, 72].map((n) => [n]))).toEqual([
      1, 2, 3, 1, 2, 3, 4, 5,
    ])
    expect(digits([48, 50, 52, 53, 55].map((n) => [n]))).toEqual([5, 4, 3, 2, 1])
    expect(digits([[60, 64, 67]])).toEqual([1, 3, 5])
    expect(digits([[48, 52, 55]])).toEqual([5, 3, 1])
    expect(
      digits([
        [60, 61, 62, 63, 64, 65],
        [60, 78],
      ]).every((n) => n === undefined),
    ).toBe(true)
    expect(digits([[12], [110]])).toEqual([undefined, undefined])
    expect(new Set(digits([[60], [60], [60]])).size).toBe(1)
    expect(describeBar(music([[60], [72]]), 0)?.lesson).toBe('jumps')
  })
  test('held fingers remain occupied across later attacks, including a hand remap', () => {
    const m = new Midi()
    m.addTrack()
      .addNote({ midi: 60, duration: 2, time: 0 })
      .addNote({ midi: 62, time: 0.5, duration: 1 })
    m.addTrack().addNote({ midi: 64, time: 1, duration: 0.5 })
    const score = decode(m.toArray()).score
    const original = structuredClone(score)
    const result = analyze(score, '')
    expect(new Set(Object.values(result.guide.fingers)).size).toBe(3)
    const moved = assign(score, 'track:1')
    const remapped = analyze(score, 'track:1')
    expect(remapped.guide.mapping).toBe('track:1')
    expect(remapped.guide.fingers[moved.notes[0].id!]).toBeGreaterThan(
      remapped.guide.fingers[moved.notes[1].id!],
    )
    expect(score).toEqual(original)
    expect(moved.notes.map((n) => n.id)).toEqual(decode(m.toArray()).score.notes.map((n) => n.id))
  })
  test('separates chords from melodic leaps and recognizes inversions and timing patterns', () => {
    expect(describeBar(music([[60, 64, 67]]), 0)?.lesson).toBe('major-triads')
    expect(describeBar(music([[64, 67, 72]]), 0)?.lesson).toBe('first')
    expect(describeBar(music([[67, 72, 76]]), 0)?.lesson).toBe('second')
    expect(
      describeBar(
        music([
          [60, 64, 67],
          [60, 65, 69],
        ]),
        0,
      )?.lesson,
    ).toBe('leading')
    expect(describeBar(music([[60], [60], [60]]), 0)?.lesson).toBe('pulse')
    const m = new Midi()
    m.addTrack().addNote({ midi: 65, time: 0.25, duration: 0.5 })
    expect(describeBar(decode(m.toArray()).score, 0)?.lesson).toBe('syncopation')
  })
  test('stable IDs for unisons, repetitions and duplicated tracks', () => {
    const m = new Midi()
    for (let j = 0; j < 2; j++) {
      const t = m.addTrack()
      for (const time of [0, 0, 1]) t.addNote({ midi: 60, time, duration: 0.25 })
    }
    const score = decode(m.toArray()).score
    expect(new Set(score.notes.map((n) => n.id)).size).toBe(6)
    expect(Object.keys(analyze(score, '').guide.fingers)).toHaveLength(2)
  })
  test('recovers after an impossible chord even when later notes overlap', () => {
    const midi = new Midi()
    const track = midi.addTrack()
    for (const p of [60, 76]) track.addNote({ midi: p, time: 0, duration: 0.51 })
    for (let i = 1; i <= 64; i++)
      track.addNote({ midi: [64, 66, 62][i % 3], time: i * 0.5, duration: 0.51 })
    const score = decode(midi.toArray()).score
    const { guide } = analyze(score, '')
    expect(score.notes.slice(0, 3).every((n) => !fingerAt(guide, n.id))).toBe(true)
    expect(score.notes.slice(3).every((n) => !!fingerAt(guide, n.id))).toBe(true)
  })
  test('unequal unisons share one editable fingering on the first attack and reserve the longer hold', () => {
    const midi = new Midi()
    midi.addTrack().addNote({ midi: 60, time: 0, duration: 0.1 })
    midi
      .addTrack()
      .addNote({ midi: 60, time: 0, duration: 1 })
      .addNote({ midi: 64, time: 0.5, duration: 0.5 })
    const score = decode(midi.toArray()).score
    const { guide, passages } = analyze(score, '')
    const rows = barNotes(score, 0)
    expect(rows).toHaveLength(2)
    expect(rows[0].original).toBe(score.notes[0])
    expect(rows[0].d).toBe(1)
    expect(score.notes[0].d).toBeCloseTo(0.1)
    const first = score.notes[0].id!
    expect(passages[0].ids).toEqual([first, score.notes[2].id])
    expect(fingerAt(guide, first)).toBeDefined()
    expect(fingerAt(guide, first)).not.toBe(fingerAt(guide, score.notes[2].id))
    guide.edits.fingers[first] = null
    expect(score.notes.slice(0, 2).every((n) => !fingerAt(guide, n.id))).toBe(true)
    expect(fingerAt(analyze(score, 'track:1').guide, first)).toBeUndefined()
  })
  test('validates and limits dense passages', () => {
    const score = music(Array.from({ length: 1024 }, () => [36, 40, 43, 60, 64, 67]))
    const { guide, passages } = analyze(score, '')
    expect(Object.keys(guidance.parse(guide).fingers)).toHaveLength(6144)
    expect(excerpts.parse(passages.map((p) => p.excerpt))).toHaveLength(4)
    expect(new Set(passages.flatMap((p) => [p.excerpt.start, p.excerpt.end])).size).toBe(8)
  })
  test('rejects unknown choices, lessons, bars and extraneous provider data, preserves edits', () => {
    const analysis = analyze(music([[60], [62], [64], [65], [67]]), '')
    const p = analysis.passages[0]
    const request = excerpts.parse([p.excerpt])
    const review = { choice: 0, bar: 0, lesson: p.excerpt.lessons[0], tip: 'Relax at the end.' }
    for (const invalid of [
      { bar: 5 },
      { choice: 42 },
      { lesson: 'not-a-lesson' },
      { tip: '' },
      { finger: 5 },
    ])
      expect(() => parseReviews({ reviews: [{ ...review, ...invalid }] }, request)).toThrow()
    expect(() => parseReviews({ reviews: [] }, request)).toThrow()
    expect(() => excerpts.parse([{ ...request[0], filename: 'personal.mid' }])).toThrow()
    const draft = guidance.parse(analysis.guide)
    draft.edits.fingers[p.ids[0]] = null
    draft.edits.fingers[p.ids[1]] = 5
    draft.edits.tips[0] = 'My own note'
    const updated = applyReviews(draft, analysis, parseReviews({ reviews: [review] }, request))
    expect(tipAt(updated, 0)).toBe('My own note')
    expect(updated.bars[0].tip).toBe(review.tip)
    expect(fingerAt(updated, p.ids[0])).toBeUndefined()
    expect(fingerAt(updated, p.ids[1])).toBe(5)
  })
  test('switching between AI and offline choices cannot duplicate a manually selected finger', () => {
    const analysis = analyze(music([[62, 65, 69]]), '')
    const { ids, excerpt } = analysis.passages[0]
    excerpt.choices = [
      [1, 3, 5],
      [1, 2, 4],
    ]
    const draft = guidance.parse(analysis.guide)
    const review = {
      choice: 1,
      bar: 0,
      lesson: excerpt.lessons[0],
      tip: 'Listen to the middle note.',
    }
    draft.edits.fingers[ids[1]] = 4
    const updated = applyReviews(draft, analysis, [review])
    expect(ids.map((id) => fingerAt(updated, id))).toEqual([1, 4, 5])
    const alternate = applyReviews(analysis.guide, analysis, [review])
    alternate.edits.fingers[ids[2]] = 3
    const reapplied = reapplyOffline(alternate, analysis)
    expect(ids.map((id) => fingerAt(reapplied, id))).toEqual([1, 2, 3])
  })
  test('only accepts HTTPS or plain HTTP on loopback, without embedded secrets', () => {
    for (const url of [
      'http://example.com',
      'http://localhost.example.org',
      'file:///tmp',
      'https://a:b@demo.co',
      'https://api.example.org/?secret=123',
    ])
      expect(provider.safeParse({ url, model: 'test' }).success).toBe(false)
    for (const url of [
      'https://example.com/api/v1/',
      'http://127.0.0.1:3000/v1',
      'http://[::1]:5000/v1',
    ])
      expect(provider.safeParse({ url, model: 'test' }).success).toBe(true)
  })
})
