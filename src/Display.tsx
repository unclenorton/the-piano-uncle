import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { instrument as audio, type Transport } from './sound'
import { label } from './catalog'
import { lower } from './engine'
import { fingerAt, type SongGuidance } from './guidance'
import { physicalNotes } from './fingering'
const Sheet = lazy(() => import('./Sheet'))
const black = (p: number) => [1, 3, 6, 8, 10].includes(p % 12)
let x = 0
const keys = Array.from({ length: 88 }, (_, i) => {
  const p = i + 21,
    b = black(p)
  return { p, b, x: b ? x - 0.31 : x++, w: b ? 0.62 : 1 }
})
const order = keys.slice().sort((a, b) => Number(a.b) - Number(b.b))
const colors = { Left: '#7db9ec', Right: '#efb56e' }
export function Display({
  player,
  view,
  names,
  guide,
}: {
  player: Transport
  view: boolean
  names: boolean
  guide?: SongGuidance
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fingers = useRef(new Map<number, number>())
  const [height, setHeight] = useState(120)
  useEffect(() => {
    const el = canvas.current!,
      c = el.getContext('2d')!
    let w = 0,
      h = 0,
      k = 0,
      kh = 0,
      frame = 0
    const notes: ReturnType<typeof physicalNotes> = guide
      ? physicalNotes(player.score.notes)
      : player.score.notes
    const longest = notes.reduce((a, n) => Math.max(a, n.d), 0)
    const resize = new ResizeObserver(() => {
      const scale = devicePixelRatio
      w = el.clientWidth
      h = el.clientHeight
      k = w / 52
      kh = Math.min(154, Math.max(95, k * 5.5))
      setHeight(kh)
      el.width = w * scale
      el.height = h * scale
      c.scale(scale, scale)
    })
    resize.observe(el)
    function draw() {
      frame = requestAnimationFrame(draw)
      if (!w) return
      const t = player.t,
        base = h - kh,
        window = (4 * player.opts.speed) / 100,
        px = base / window
      const target = player.attempt
      const feedback = player.feedback
      const active = new Map<number, string>()
      const keyDigits = new Map<number, number>()
      c.clearRect(0, 0, w, h)
      if (!view) {
        for (const key of keys)
          if (!key.b) {
            c.fillStyle = key.p % 12 === 0 ? '#ffffff15' : '#ffffff08'
            c.fillRect(key.x * k, 0, 1, base)
          }
        const bars = player.score.bars
        for (let i = lower(bars, t); i < bars.length && bars[i].t < t + window; i++) {
          const y = base - (bars[i].t - t) * px
          c.fillStyle = '#ffffff18'
          c.fillRect(0, y, w, 1)
          c.font = '12px Inter Variable'
          c.fillStyle = '#a6ada8'
          c.fillText(String(i + 1), 9, y - 7)
        }
      }
      for (
        let i = lower(notes, t - longest - 0.001);
        i < notes.length && notes[i].t < t + window;
        i++
      ) {
        const n = notes[i],
          key = keys[n.p - 21]
        if (!key || n.t + n.d < t || n.t >= player.opts.end) continue
        const color = colors[n.hand]
        const digit = fingerAt(guide, n.id)
        if (player.running && !player.countdown && n.t <= t && n.t + n.d > t) {
          active.set(n.p, color)
          if (digit) keyDigits.set(n.p, digit)
        }
        if (view) continue
        const y = base - (n.t + n.d - t) * px
        const size = Math.max(4, Math.min(base - y, n.d * px) - 2)
        const center = (key.x + key.w / 2) * k
        c.globalAlpha = target.hits.has(n.original ?? n)
          ? 0.38
          : player.opts.hand === 'Both' || player.opts.hand === n.hand
            ? 1
            : 0.5
        c.fillStyle = color
        c.beginPath()
        c.roundRect(key.x * k + 1, y, key.w * k - 2, size, 4)
        c.fill()
        if (digit && size >= 10) {
          c.fillStyle = '#19241f'
          c.font = 'bold ' + Math.min(13, Math.floor(size)) + 'px sans-serif'
          c.textAlign = 'center'
          c.fillText(String(digit), center, y + size - 2)
          c.textAlign = 'left'
        }
        if (names && size > (digit ? 29 : 15)) {
          c.fillStyle = '#202825'
          c.font = 'bold 10px sans-serif'
          c.textAlign = 'center'
          c.fillText(label(n.p).slice(0, -1), center, y + size - (digit ? 17 : 5))
          c.textAlign = 'left'
        }
        c.globalAlpha = 1
      }
      if (player.running && player.opts.mode === 'Learn' && t >= target.next)
        for (const n of target.waiting) {
          active.set(n.p, colors[n.hand])
          const digit = fingerAt(guide, n.id)
          if (digit) keyDigits.set(n.p, digit)
        }
      for (const a of audio.voices)
        if (a.from <= audio.now && a.until > audio.now && !active.has(a.p))
          active.set(a.p, '#8ad6b4')
      for (const p of audio.held.keys()) active.set(p, '#8ad6b4')
      if (feedback && audio.now - feedback.at < 0.27)
        active.set(feedback.p, feedback.good ? '#7ad9a1' : '#ff7765')
      c.fillStyle = '#111514'
      c.fillRect(0, base, w, kh)
      for (const key of order) {
        const { p, b } = key,
          left = key.x * k,
          width = key.w * k - 1,
          hh = (b ? 0.61 : 1) * kh
        c.fillStyle = active.get(p) ?? (b ? '#1d211f' : '#f9f5eb')
        c.beginPath()
        c.roundRect(left, base, width, hh - 2, [0, 0, 4, 4])
        c.fill()
        c.fillStyle = '#0002'
        c.fillRect(left + 1, base + hh - 7, width - 2, 4)
        const finger = keyDigits.get(p)
        if (finger) {
          c.fillStyle = '#1b2420'
          c.font = 'bold 12px sans-serif'
          c.textAlign = 'center'
          c.fillText(String(finger), left + width / 2, base + hh - (b ? 12 : 30))
          c.textAlign = 'left'
        }
        if (!b && (names || p % 12 === 0)) {
          c.fillStyle = '#545852'
          c.font = '10px sans-serif'
          c.textAlign = 'center'
          c.fillText(label(p), left + width / 2, h - 16)
          c.textAlign = 'left'
        }
      }
      c.fillStyle = '#ce745a'
      c.fillRect(0, base - 3, w, 3)
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      for (const p of fingers.current.values()) audio.release(p)
      fingers.current.clear()
    }
  }, [player, view, names, guide])
  const up = (e: React.PointerEvent) => {
    const p = fingers.current.get(e.pointerId)
    if (p) audio.release(p)
    fingers.current.delete(e.pointerId)
  }
  return (
    <div className="display">
      <canvas
        ref={canvas}
        aria-label="Interactive 88-key piano"
        onPointerDown={(e) => {
          const el = e.currentTarget,
            px = (e.nativeEvent.offsetX / el.clientWidth) * 52,
            y = e.nativeEvent.offsetY - el.clientHeight + height
          if (y < 0) return
          const key = order.findLast(
            (key) => px >= key.x && px <= key.x + key.w && (!key.b || y < height * 0.61),
          )
          if (key) {
            el.setPointerCapture(e.pointerId)
            fingers.current.set(e.pointerId, key.p)
            audio.press(key.p, 0.8, performance.now(), true)
          }
        }}
        onPointerUp={up}
        onPointerCancel={up}
      />
      {view && (
        <div className="sheet" style={{ bottom: height + 3 }}>
          <Suspense fallback="Preparing score…">
            <Sheet player={player} names={names} guide={guide} />
          </Suspense>
        </div>
      )}
    </div>
  )
}
