import { isPracticeTarget } from './engine'
import type { Hand, NoteEvent } from './model'

type Shape = { digits: number[]; cost: number; previous: number }
type Layer = { t: number; notes: NoteEvent[]; shapes: Shape[] }

// Enumerate ordered subsets of 1–5. In either hand, work from the thumb side out.
const combinations = Array.from({ length: 6 }, (_, size) =>
  Array.from({ length: 32 }, (_, bits) =>
    [1, 2, 3, 4, 5].filter((i) => bits & (1 << (i - 1))),
  ).filter((d) => d.length === size),
)
const black = (p: number) => [1, 3, 6, 8, 10].includes(p % 12)
const reach = [
  [0, 5, 8, 10, 12],
  [0, 0, 4, 6, 9],
  [0, 0, 0, 4, 7],
  [0, 0, 0, 0, 4],
]
function shapeCost(notes: NoteEvent[], digits: number[], alternate: boolean) {
  let cost = 0
  // Prefer the conventional 1–3–5 for root-position triads in either hand.
  if (
    !alternate &&
    notes.length === 3 &&
    Math.abs(notes[2].p - notes[0].p) === 7 &&
    [3, 4].includes(Math.abs(notes[1].p - notes[0].p)) &&
    digits.join('') !== '135'
  )
    cost += 2
  for (let i = 0; i < digits.length; i++) {
    const f = digits[i]
    if (black(notes[i].p) && (f === 1 || f === 5)) cost += 1
    if (digits.length === 1) cost += Math.abs(f - (alternate ? 2 : 3)) * 0.14
    for (let j = i + 1; j < digits.length; j++) {
      const span = Math.abs(notes[j].p - notes[i].p)
      if (span > reach[f - 1][digits[j] - 1]) return Infinity
      const ideal = (digits[j] - f) * 1.8 + (f === 1 ? 0.5 : 0)
      cost += Math.abs(span - ideal) * (alternate ? 0.35 : 0.65)
    }
  }
  return cost
}
function motion(
  a: NoteEvent,
  f: number,
  b: NoteEvent,
  g: number,
  direction: number,
  alternate: boolean,
) {
  const move = (b.p - a.p) * direction
  const diff = g - f
  if (!move) return f === g ? 0 : 1.6
  const distance = Math.abs(move)
  const rest = b.t - a.t - a.d
  if (rest > 0.45) return 0
  if (!diff) return 5 + Math.min(distance, 10) * 0.4
  if (move * diff < 0) {
    const thumb = (move > 0 ? g : f) === 1
    return (thumb ? (alternate ? 2.1 : 1.45) + Math.abs(Math.abs(diff) - 2) : 7) + distance * 0.22
  }
  return (
    Math.abs(distance - Math.abs(diff) * 1.8) * 0.65 +
    (distance <= 2 && Math.abs(diff) > 1 ? 1.2 : 0)
  )
}

// Dynamic programming over successive sets of depressed keys. Held notes constrain
// transitions. Bound the backtrace on long uninterrupted performances.
export function solveHand(input: NoteEvent[], hand: Hand, alternate = false) {
  const result: Record<string, number> = {}
  const direction = hand === 'Right' ? 1 : -1
  const notes = input.filter((n) => isPracticeTarget(n, hand) && n.id)
  let layers: Layer[] = []
  let active: NoteEvent[] = []
  function flush(keepLast = false) {
    const last = layers.at(-1)
    if (!last) return
    const best = last.shapes.reduce((a, b) => (a.cost <= b.cost ? a : b))
    let node = best
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i]
      layer.notes.forEach((n, k) => {
        // Notes already held at recovery may have no viable fingering at onset.
        if (n.t === layer.t) result[n.id!] = node.digits[k]
      })
      if (i) node = layers[i - 1].shapes[node.previous]
    }
    layers = keepLast ? [{ ...last, shapes: [{ ...best, cost: 0 }] }] : []
  }
  for (let i = 0; i < notes.length;) {
    const t = notes[i].t
    const attack: NoteEvent[] = []
    while (i < notes.length && notes[i].t === t) attack.push(notes[i++])
    const held = active.filter((n) => n.t + n.d > t + 1e-6 && !attack.some((a) => a.p === n.p))
    active = [...held, ...attack].sort((a, b) => direction * (a.p - b.p))
    const prev = layers.at(-1)
    const shapes: Shape[] = []
    for (const digits of combinations[active.length] ?? []) {
      const local = shapeCost(active, digits, alternate)
      if (!Number.isFinite(local)) continue
      if (!prev) {
        if (held.some((n) => result[n.id!] && result[n.id!] !== digits[active.indexOf(n)])) continue
        shapes.push({ digits, cost: local, previous: -1 })
        continue
      }
      let cost = Infinity,
        previous = -1
      for (let k = 0; k < prev.shapes.length; k++) {
        const candidate = prev.shapes[k]
        if (held.some((n) => candidate.digits[prev.notes.indexOf(n)] !== digits[active.indexOf(n)]))
          continue
        let transition = 0
        for (const n of attack) {
          const f = digits[active.indexOf(n)]
          let closest = Infinity
          prev.notes.forEach((p, j) => {
            if (!held.includes(p))
              closest = Math.min(
                closest,
                motion(p, candidate.digits[j], n, f, direction, alternate),
              )
          })
          if (Number.isFinite(closest)) transition += closest
        }
        const total = candidate.cost + local + transition / attack.length
        if (total < cost) {
          cost = total
          previous = k
        }
      }
      if (previous >= 0) shapes.push({ digits, cost, previous })
    }
    if (!shapes.length) {
      flush()
      // Try again with the keys still down at the next attack, even during legato.
      continue
    }
    layers.push({ t, notes: active, shapes })
    if (layers.length >= 256) flush(true)
  }
  flush()
  return result
}

// Attempt and Sheet use the first attack. Retain its ID and hit-test identity
// while reserving the key for the longest hold, without mutating playback.
type PhysicalNote = NoteEvent & { original?: NoteEvent }
export function physicalNotes(notes: NoteEvent[], skipAmbiguous = false) {
  const output: PhysicalNote[] = []
  for (let i = 0; i < notes.length;) {
    const t = notes[i].t
    const pitches = new Map<number, PhysicalNote | null>()
    while (i < notes.length && notes[i].t === t) {
      const n = notes[i++]
      if (!isPracticeTarget(n, 'Both')) continue
      // A user can edit either hand, but the solver must not guess between them.
      const key = !skipAmbiguous && n.hand === 'Left' ? n.p + 128 : n.p
      const prior = pitches.get(key)
      if (prior === null) continue
      if (!prior) pitches.set(key, n)
      else if (prior.hand !== n.hand) pitches.set(key, null)
      else if (prior.d < n.d)
        pitches.set(key, { ...prior, original: prior.original ?? prior, d: n.d })
    }
    for (const n of pitches.values()) if (n) output.push(n)
  }
  return output
}
