import type { Bar, NoteEvent, PracticeResult, PracticeSession, Score } from './model'
export const percent = (x: number, y: number) => (y ? Math.round((100 * x) / y) : null)
export const pitchScore = (r: PracticeResult) => percent(r.correct, r.expected + r.extra)
export const timingScore = (r: PracticeResult) =>
  r.mode === 'Perform' ? percent(r.correct - r.early - r.late, r.correct) : null
export const condition = (r: PracticeResult) =>
  [r.id, r.mode, r.hand, r.speed, r.start, r.end, r.window, r.tight, r.mapping].join('/')
export const time = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
export function lower<T extends { t: number }>(a: T[], t: number) {
  let lo = 0,
    hi = a.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (a[mid].t < t) lo = mid + 1
    else hi = mid
  }
  return lo
}
export function barAt(s: Score, t: number) {
  return Math.max(0, lower(s.bars, t + 1e-7) - 1)
}
export function assign(score: Score, rule: string) {
  if (!rule) return score
  const [method, value] = rule.split(':')
  return {
    ...score,
    notes: score.notes.map((n): NoteEvent => ({
      ...n,
      hand: (method === 'track' ? n.track === +value : n.p >= +value) ? 'Right' : 'Left',
    })),
  }
}
export function isPracticeTarget(note: NoteEvent, hand: PracticeSession['hand']) {
  return note.p >= 21 && note.p <= 108 && (hand === 'Both' || note.hand === hand)
}
export function countInInterval(bar: Bar, quarterBpm: number, speed: number) {
  return (60 / quarterBpm) * (4 / bar.unit) * (100 / speed)
}
export class Attempt {
  notes: NoteEvent[]
  hits = new Set<NoteEvent>()
  extra = 0
  early = 0
  late = 0
  cursor = 0
  errors = new Map<number, number>()
  groupEnd = 0
  constructor(
    public score: Score,
    public options: PracticeSession,
  ) {
    const { start, end, hand } = options
    // Multiple tracks can ask for the same physical key at one instant.
    const lastOnset = new Map<number, number>()
    this.notes = score.notes.slice(lower(score.notes, start), lower(score.notes, end)).filter((n) => {
      if (!isPracticeTarget(n, hand) || lastOnset.get(n.p) === n.t) return false
      lastOnset.set(n.p, n.t)
      return true
    })
    this.advance()
  }
  get next() {
    return this.notes[this.cursor]?.t ?? Infinity
  }
  advance() {
    while (this.cursor < this.notes.length && this.hits.has(this.notes[this.cursor])) this.cursor++
    if (this.cursor >= this.groupEnd) this.groupEnd = lower(this.notes, this.next + 0.035)
  }
  get waiting() {
    return this.notes.slice(this.cursor, this.groupEnd).filter((n) => !this.hits.has(n))
  }
  error(bar: number) {
    this.errors.set(bar, (this.errors.get(bar) || 0) + 1)
  }
  input(p: number, t: number) {
    const o = this.options,
      learn = o.mode === 'Learn'
    if (o.mode === 'Listen' || (learn && t < this.next - 0.04)) return
    let match: NoteEvent | undefined
    const range = (o.window * o.speed) / 100000
    const end = learn ? this.groupEnd : lower(this.notes, t + range + 1e-8)
    for (let i = learn ? this.cursor : lower(this.notes, t - range - 1e-8); i < end; i++) {
      const n = this.notes[i]
      if (n.p === p && !this.hits.has(n) && (!match || Math.abs(n.t - t) < Math.abs(match.t - t) - 1e-8))
        match = n
    }
    if (!match) {
      this.extra++
      this.error(barAt(this.score, t))
      return false
    }
    this.hits.add(match)
    if (!learn && Math.abs(t - match.t) > (o.tight * o.speed) / 100000 + 1e-8) {
      if (t < match.t) this.early++
      else this.late++
      this.error(match.bar)
    }
    if (learn) this.advance()
    return true
  }
  finish(id: string, seconds: number, t: number, complete = true): PracticeResult {
    const errors = new Map(this.errors)
    const due =
      this.options.mode === 'Listen'
        ? []
        : complete
          ? this.notes
          : this.notes.filter((n) => n.t <= t || this.hits.has(n))
    for (const n of due) if (!this.hits.has(n)) errors.set(n.bar, (errors.get(n.bar) || 0) + 1)
    return {
      ...this.options,
      id,
      date: Date.now(),
      seconds,
      expected: due.length,
      correct: this.hits.size,
      extra: this.extra,
      early: this.early,
      late: this.late,
      weak: [...errors.keys()].sort((a, b) => errors.get(b)! - errors.get(a)! || a - b),
      complete,
    }
  }
}
export class PlaybackClock {
  origin = 0
  position = 0
  rate = 1
  start(now: number, t: number, speed: number) {
    this.origin = now
    this.position = t
    this.rate = speed / 100
  }
  at(now: number) {
    return this.position + (now - this.origin) * this.rate
  }
  when(t: number) {
    return this.origin + (t - this.position) / this.rate
  }
}
