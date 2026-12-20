import { useEffect, useRef } from 'react'
import {
  Renderer,
  Stave,
  StaveNote,
  Voice,
  Formatter,
  Accidental,
  StaveTie,
  StaveConnector,
  FretHandFinger,
} from 'vexflow'
import { barAt, lower } from './engine'
import { label } from './catalog'
import type { Transport } from './sound'
import type { NoteEvent } from './model'
import { fingerAt, type SongGuidance } from './guidance'

const maxBars = 6
const minBarWidth = 182

export default function Sheet({
  player,
  names,
  guide,
}: {
  player: Transport
  names: boolean
  guide?: SongGuidance
}) {
  const page = useRef({ first: 0, last: -1 })
  const ref = useRef<HTMLDivElement>(null),
    cursor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!,
      line = cursor.current!,
      { notes, bars } = player.score
    const frameBox = el.closest<HTMLElement>('.sheet')
    // VexFlow sets an inline pixel width on el. Measure its responsive parent instead.
    const container = el.parentElement!
    const boxes = new Map<number, { x: number; width: number }>()
    let active = -1,
      frame = 0
    let points: { t: number; x: number }[] = []
    let marks: { n: NoteEvent; node: SVGElement }[] = []
    const longest = notes.reduce((a, n) => Math.max(a, n.d), 0)
    function prepare(index: number) {
      const bar = bars[index]
      const events = notes
        .slice(lower(notes, bar.t - longest - 0.01), lower(notes, bar.end))
        .filter((n) => n.t + n.d > bar.t + 0.0001)
      // Preserve fast runs such as the thirty-second notes in Für Elise.
      const sixteenth = ((bar.end - bar.t) * bar.unit) / (bar.beats * 16)
      const grid = events.some((n) => n.d < sixteenth * 0.8) ? 32 : 16
      const count = Math.max(1, Math.round((bar.beats * grid) / bar.unit))
      const q = (bar.end - bar.t) / count
      const formatter = new Formatter()
      const entries: {
        group?: NoteEvent[]
        glyph: StaveNote
        t: number
        upper: boolean
      }[] = []
      const voices = (['treble', 'bass'] as const).map((clef, j) => {
        const voice = new Voice({ numBeats: bar.beats, beatValue: bar.unit }).setMode(
          Voice.Mode.SOFT,
        )
        const groups = new Map<number, NoteEvent[]>()
        for (const n of events) {
          if (n.hand !== (j ? 'Left' : 'Right')) continue
          const a = Math.min(count - 1, Math.max(0, Math.round((n.t - bar.t) / q)))
          if (!groups.has(a)) groups.set(a, [])
          if (!groups.get(a)!.some((v) => v.p === n.p)) groups.get(a)!.push(n)
        }
        const positions = [...groups.keys()].sort((a, b) => a - b)
        let pos = 0
        while (pos < count) {
          const group = groups.get(pos)?.sort((a, b) => a.p - b.p)
          const next = positions.find((p) => p > pos) ?? count
          const end = group
            ? Math.min(next, Math.max(pos + 1, Math.round((group[0].t + group[0].d - bar.t) / q)))
            : next
          const onset = pos
          while (pos < end) {
            const duration = [32, 16, 8, 4, 2, 1].find((v) => v <= grid && v <= end - pos)!
            const keys = group
              ? group.map((n) =>
                  label(n.p)
                    .replace('♯', '#')
                    .toLowerCase()
                    .replace(/(-?\d+)$/, '/$1'),
                )
              : [j ? 'd/3' : 'b/4']
            const glyph = new StaveNote({
              keys,
              clef,
              duration: String(grid / duration) + (group ? '' : 'r'),
              autoStem: true,
            })
            if (group)
              group.forEach((n, i) => {
                const digit = fingerAt(guide, n.id)
                if (digit && pos === onset && n.bar === index)
                  glyph.addModifier(
                    new FretHandFinger(String(digit), { headPlacement: true }).setPosition(
                      j ? 'below' : 'above',
                    ),
                    i,
                  )
              })
            entries.push({
              glyph,
              t: bar.t + pos * q,
              group,
              upper: !j,
            })
            voice.addTickable(glyph)
            pos += duration
          }
        }
        // Each voice covers one measure of one staff, with no printed key signature.
        Accidental.applyAccidentals([voice], 'C')
        formatter.joinVoices([voice])
        return voice
      })
      // Use glyph widths plus room for the barlines. VexFlow's additional
      // allowance for staggered voices overestimates alternating-hand runs.
      formatter.preCalculateMinTotalWidth(voices)
      const minimum = Math.max(minBarWidth, formatter.getMinTotalWidth() * 1.1 + 24)
      return { index, bar, formatter, voices, entries, minimum }
    }
    function layout(idx: number) {
      el.replaceChildren()
      boxes.clear()
      marks = []
      points = []
      const width = container.clientWidth - 1
      // Leave room for the brace, clefs and meter before dividing up the music.
      const margin = 22,
        header = 64,
        available = width - 2 * margin - header
      function fit(anchor: number, backward = false) {
        const row = [prepare(anchor)]
        let spare = available - row[0].minimum
        while (row.length < maxBars && spare >= minBarWidth) {
          // Fill a short final page from the left.
          const next = row.at(-1)!.index + 1
          const prev = row[0].index - 1
          const i = next === bars.length || (backward && prev >= 0) ? prev : next
          if (i < 0) break
          const item = prepare(i)
          if (item.minimum > spare) break
          if (i === prev) row.unshift(item)
          else row.push(item)
          spare -= item.minimum
        }
        return { row, spare }
      }
      // Retain the row across seeks. Turn on its last bar so the next phrase is visible.
      const { first, last } = page.current
      const backward = idx === first - 1 && first < bars.length
      const through = Math.min(idx + 1, bars.length - 1)
      const keep = idx >= first && through <= last
      let { row, spare } = backward || keep ? fit(first, backward) : fit(idx)
      // A resize or new fingerings may have made the previous row too wide.
      if (idx < row[0].index || (idx > row[0].index && through > row.at(-1)!.index))
        ({ row, spare } = fit(idx))
      page.current = { first: row[0].index, last: row.at(-1)!.index }
      const renderer = new Renderer(el, Renderer.Backends.SVG)
      renderer.resize(width, 310)
      const ctx = renderer.getContext()
      const ties = new Map<NoteEvent, { note: StaveNote; index: number }>()
      let x = margin
      for (const { index, bar, formatter, voices, entries, minimum } of row) {
        const leading = index === page.current.first
        const span = minimum + spare / row.length + (leading ? header : 0)
        boxes.set(index, { x, width: span })
        const staves = [new Stave(x, 38, span), new Stave(x, 161, span)]
        staves.forEach((staff, j) => {
          if (leading)
            staff.addClef(j ? 'bass' : 'treble').addTimeSignature(bar.beats + '/' + bar.unit)
          staff.setContext(ctx).draw()
        })
        new StaveConnector(staves[0], staves[1]).setType('singleLeft').setContext(ctx).draw()
        if (leading)
          new StaveConnector(staves[0], staves[1]).setType('brace').setContext(ctx).draw()
        formatter.formatToStave(voices, staves[0])
        voices.forEach((v, j) => v.draw(ctx, staves[j]))
        ctx.setFont('sans-serif', 10)
        ctx.fillText(String(index + 1), x + 3, 25)
        for (const { glyph, t, group, upper } of entries) {
          group?.forEach((note, i) => {
            const previous = ties.get(note)
            if (previous)
              new StaveTie({
                firstNote: previous.note,
                lastNote: glyph,
                firstIndexes: [previous.index],
                lastIndexes: [i],
              })
                .setContext(ctx)
                .draw()
            ties.set(note, { note: glyph, index: i })
          })
          const n = group?.[0]
          const abs = glyph.getAbsoluteX() + 5
          points.push({ t, x: abs })
          if (!n) continue
          if (names) ctx.fillText(label(n.p), abs - 6, upper ? (guide ? 14 : 50) : 295)
          const node = glyph.getSVGElement()
          if (node) marks.push({ n, node })
        }
        x += span
      }
      points.sort((a, b) => a.t - b.t)
      points.push({ t: row.at(-1)!.bar.end, x: width - margin })
    }
    function render() {
      const t = player.t,
        idx = barAt(player.score, t)
      if (active !== idx) {
        active = idx
        try {
          if (!boxes.has(idx) || (idx < bars.length - 1 && !boxes.has(idx + 1))) layout(idx)
          const box = boxes.get(idx)!
          el.style.setProperty('--bar-offset', box.x + 'px')
          el.style.setProperty('--bar-width', box.width + 'px')
          line.hidden = false
        } catch {
          boxes.clear()
          el.textContent =
            'This measure is too complex to display. Switch to falling keys to continue.'
          line.hidden = true
        }
      }
      const i = lower(points, t + 1e-7),
        a = points[i - 1],
        b = points[i]
      if (a && b) line.style.left = a.x + ((b.x - a.x) * (t - a.t)) / (b.t - a.t) + 'px'
      for (const { n, node } of marks) {
        const color = player.attempt.hits.has(n)
          ? '#318355'
          : n.t <= t && n.t + n.d > t
            ? '#be6735'
            : '#202821'
        if (node.dataset.highlight !== color) {
          node.style.fill = color
          node.dataset.highlight = color
        }
      }
      frame = requestAnimationFrame(render)
    }
    const obs = new ResizeObserver(() => {
      if (frameBox) {
        // Let VexFlow reformat at the available width after scaling both staves.
        const zoom = Math.min(1, Math.max(0.35, (frameBox.clientHeight - 2) / 310))
        container.style.zoom = String(zoom)
      }
      boxes.clear()
      active = -1
    })
    if (frameBox) obs.observe(frameBox)
    obs.observe(container)
    render()
    return () => {
      cancelAnimationFrame(frame)
      obs.disconnect()
    }
  }, [player, names, guide])
  return (
    <div className="score">
      <div ref={ref} />
      <div ref={cursor} className="cursor" />
    </div>
  )
}
