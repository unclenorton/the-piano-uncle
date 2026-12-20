import { lower, assign } from './engine'
import { solveHand, physicalNotes } from './fingering'
import { mappingKey, type Analysis, type Excerpt, type SongGuidance } from './guidance'
import type { LessonId } from './concepts'
import type { Score, NoteEvent, PracticeSession } from './model'

export function barNotes(score: Score, index: number) {
  const bar = score.bars[index]
  return bar
    ? physicalNotes(score.notes.slice(lower(score.notes, bar.t), lower(score.notes, bar.end)))
    : []
}

function chordType(pitches: number[]): LessonId {
  const pcs = [...new Set(pitches.map((p) => p % 12))]
  for (const root of pcs) {
    const shape = pcs
      .map((p) => (p - root + 12) % 12)
      .sort((a, b) => a - b)
      .join(',')
    if (shape === '0,4,7,10') return 'sevenths'
    if (shape !== '0,3,7' && shape !== '0,4,7') continue
    const bass = (pcs[0] - root + 12) % 12
    if (bass === 7) return 'second'
    if (bass !== 0) return 'first'
    return shape === '0,3,7' ? 'minor-triads' : 'major-triads'
  }
  return 'thirds'
}

// Keep a rolled chord together when measuring leaps and rhythm. Measure the
// motion between shapes, not the interval between adjacent chord members.
function onsets(side: NoteEvent[]) {
  const groups: { t: number; d: number; pitches: number[] }[] = []
  for (const n of side) {
    const latest = groups.at(-1)
    if (latest && n.t - latest.t < 0.035 && !latest.pitches.includes(n.p)) {
      latest.pitches.push(n.p)
      latest.d = Math.max(latest.d, n.d)
    } else groups.push({ t: n.t, d: n.d, pitches: [n.p] })
  }
  for (const g of groups) g.pitches.sort((a, b) => a - b)
  return groups
}

// Feature tags are shared by Smart Import and post-session suggestions.
export function describeBar(score: Score, index: number, hand: PracticeSession['hand'] = 'Both') {
  const notes = barNotes(score, index).filter((n) => hand === 'Both' || n.hand === hand)
  const tags = new Map<LessonId, { weight: number; tip: string }>()
  function tag(lesson: LessonId, weight: number, tip: string) {
    if ((tags.get(lesson)?.weight ?? 0) < weight) tags.set(lesson, { weight, tip })
  }
  const bar = score.bars[index]
  if (!bar || !notes.length) return
  const hands = ['Left', 'Right'] as const
  const sides = hands.map((h) => notes.filter((n) => n.hand === h))
  if (sides.every((s) => s.length)) {
    const leftTimes = new Set(sides[0].map((n) => n.t))
    const independent =
      sides[1].some((n) => !leftTimes.has(n.t)) ||
      leftTimes.size !== new Set(sides[1].map((n) => n.t)).size
    tag(
      'coordination',
      independent ? 5 : 2,
      'Play each hand alone. Listen for where the bass changes under the melody before bringing them together.',
    )
  }
  for (const side of sides) {
    let run = 0,
      repeats = 0,
      lastDirection = 0
    const groups = onsets(side)
    for (let i = 0; i < groups.length; i++) {
      const n = groups[i]
      const pulse = bar.pulse.findLastIndex((t) => t <= n.t)
      const start = bar.pulse[pulse] ?? bar.t
      const beat = (bar.pulse[pulse + 1] ?? bar.end) - start
      if (n.pitches.length >= 2) {
        const chord = chordType(n.pitches)
        tag(
          chord,
          chord === 'thirds' ? 3 : 5,
          'Play the lowest note first, then add the other tones. Try landing the whole shape at once.',
        )
      }
      if (n.pitches.some((p) => [1, 3, 6, 8, 10].includes(p % 12)))
        tag(
          'accidentals',
          2,
          'Locate the black keys in this measure before playing. Prepare the next finger while holding the previous key.',
        )
      const phase = (n.t - start) / beat
      if (Math.abs((phase % 1) - 0.5) < 0.07 && n.d > beat * 0.65)
        tag(
          'syncopation',
          6,
          'Count the half beats aloud. Keep the offbeat note sounding as the next beat passes.',
        )
      if (Math.abs(n.d / beat - 1.5) < 0.07)
        tag(
          'dotted',
          4,
          'Count the long note as three half beats. Keep the next entrance short and even.',
        )
      const prev = groups[i - 1]
      if (!prev) continue
      if (
        n.pitches.length > 1 &&
        prev.pitches.length > 1 &&
        n.pitches.join() !== prev.pitches.join()
      )
        tag(
          'leading',
          7,
          'Prepare the next shape before moving. Keep shared keys close and move the other fingers together.',
        )
      if ((n.t - prev.t) / beat < 0.6)
        tag(
          'subdivision',
          4,
          'Slow down and count the subdivisions aloud. Keep the space between fast notes even.',
        )
      const delta = n.pitches[0] - prev.pitches[0]
      if (n.pitches.join() === prev.pitches.join()) {
        repeats++
        tag(
          'pulse',
          3 + Math.min(3, repeats),
          'Release the repeated keys between attacks. Count each repetition against a steady pulse.',
        )
      } else {
        repeats = 0
        if (Math.abs(delta) >= 5)
          tag(
            'jumps',
            Math.min(10, Math.abs(delta)),
            'Look ahead to the landing key in the ' +
              side[0].hand.toLowerCase() +
              ' hand. Rehearse just the jump before adding the surrounding notes.',
          )
        else if (Math.abs(delta) > 2 && n.pitches.length === 1 && prev.pitches.length === 1)
          tag(
            'steps',
            2,
            'Find the skips first. Name the notes you pass over before playing the phrase.',
          )
      }
      run = delta && Math.abs(delta) <= 2 ? (Math.sign(delta) === lastDirection ? run + 1 : 1) : 0
      lastDirection = Math.sign(delta)
      if (run >= 3)
        tag(
          run >= 5 ? 'crossing' : 'five',
          run + 1,
          'Practice the run slowly with a light touch. Prepare each finger before releasing the previous key.',
        )
    }
  }
  if (!tags.size)
    tag(
      'reading',
      1,
      'Name the first note, look one note ahead and play this bar at a comfortable speed.',
    )
  const ranked = [...tags.entries()].sort((a, b) => b[1].weight - a[1].weight)
  const [lesson, { tip, weight }] = ranked[0]
  return {
    lesson,
    tip,
    lessons: ranked.map(([key]) => key),
    difficulty: weight + ranked.length + Math.min(16, notes.length) / 4,
  }
}

function solve(notes: NoteEvent[], alternate = false) {
  return { ...solveHand(notes, 'Left', alternate), ...solveHand(notes, 'Right', alternate) }
}

export function analyze(original: Score, mapping: string): Analysis {
  const score = assign(original, mapping)
  const physical = physicalNotes(score.notes, true)
  const guide: SongGuidance = {
    mapping: mappingKey(mapping),
    fingers: solve(physical),
    bars: {},
    edits: { tips: {}, fingers: {} },
  }
  const features = score.bars.map((_, i) => describeBar(score, i))
  const ranked: { bar: number; difficulty: number }[] = []
  features.forEach((f, bar) => {
    if (!f) return
    guide.bars[bar] = { lesson: f.lesson, tip: f.tip }
    ranked.push({ bar, difficulty: f.difficulty })
  })
  const passages: Analysis['passages'] = []
  const taken = new Set<number>()
  for (const { bar } of ranked.sort((a, b) => b.difficulty - a.difficulty)) {
    if (passages.length >= 4) break
    const start = Math.min(bar, Math.max(0, score.bars.length - 2))
    const end = Math.min(start + 1, score.bars.length - 1)
    if (taken.has(start) || taken.has(end)) continue
    const a = score.bars[start].t,
      b = score.bars[end].end
    const from = lower(physical, a),
      to = lower(physical, b)
    if (to === from || to - from > 96) continue
    const notes = physical.slice(from, to)
    const ids = notes.map((n) => n.id!)
    const local = ids.map((id) => guide.fingers[id] ?? null)
    const choices = [local]
    // Avoid replacing any held finger at a passage boundary.
    if (
      !physical.slice(0, from).some((n) => n.t + n.d > a + 1e-6) &&
      !notes.some((n) => n.t + n.d > b + 1e-6)
    ) {
      const alternative = solve(notes, true)
      const alt = ids.map((id) => alternative[id] ?? null)
      if (
        alt.some((v, i) => v !== local[i]) &&
        alt.every((v, i) => (v === null) === (local[i] === null))
      )
        choices.push(alt)
    }
    const lessons = [
      ...new Set([features[bar], features[start], features[end]].flatMap((f) => f?.lessons ?? [])),
    ].slice(0, 8)
    const excerpt: Excerpt = {
      start,
      end,
      lessons,
      choices,
      events: notes.map((n) => [
        n.bar,
        Math.round((n.t - a) * 1000),
        n.p,
        Math.round(n.d * 1000),
        n.hand === 'Right' ? 'R' : 'L',
      ]),
    }
    passages.push({ excerpt, ids })
    taken.add(start)
    taken.add(end)
  }
  return { guide, passages: passages.sort((a, b) => a.excerpt.start - b.excerpt.start) }
}
