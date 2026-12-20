import type { Library, Score, PracticeSession } from './model'
import { defaultPlayback } from './model'
import { Attempt, barAt, countInInterval, isPracticeTarget, lower, PlaybackClock } from './engine'
type Settings = Library['settings']
export type MidiDevice = { id: string; name: string }
export type Attack = { p: number; v: number; t: number; release?: number }
export class Instrument {
  ctx = new AudioContext({ latencyHint: 'interactive' })
  buffers = new Map<number, AudioBuffer>()
  voices: { p: number; from: number; until: number; source?: AudioScheduledSourceNode }[] = []
  access?: MIDIAccess
  input?: MIDIInput
  output?: MIDIOutput
  private appliedProgram: number | null = null
  held = new Map<number, Attack>()
  pedal = false
  onKey?: (attack: Attack, screen: boolean) => void
  onDisconnect?: () => void
  change?: () => void
  status = ''
  private scan = 0
  settings!: Settings
  loading?: Promise<void>
  get now() {
    return this.ctx.currentTime
  }
  async connect(settings: Settings, retry = true) {
    this.settings = settings
    const scan = ++this.scan
    this.status = 'Scanning for MIDI devices…'
    this.change?.()
    // Some CoreMIDI endpoints become available after the initial permission
    // request. Retry once, including if that first request never resolves.
    if (retry) {
      window.setTimeout(() => {
        if (scan === this.scan && this.settings.input && !this.input && !this.onDisconnect)
          void this.connect(this.settings, false)
      }, 2000)
    }
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false })
      if (scan !== this.scan) return
      if (this.access) this.access.onstatechange = null
      this.access = access
      this.status = ''
      access.onstatechange = () => this.route(this.settings)
      this.route(this.settings)
    } catch {
      if (scan !== this.scan) return
      this.status = 'MIDI access unavailable. Try rescanning.'
      this.change?.()
    }
  }
  devices(output = false): MidiDevice[] {
    const ports = output ? this.access?.outputs : this.access?.inputs
    return ports
      ? Array.from(ports.values() as Iterable<MIDIPort>)
          .filter((p) => p.state === 'connected')
          .map((p) => ({ id: p.id, name: p.name || p.id }))
      : []
  }
  route(s: Settings) {
    this.settings = s
    const input = this.access?.inputs.get(s.input === 'auto' ? this.devices()[0]?.id : s.input)
    const output = this.access?.outputs.get(s.output)
    const nextIn = input?.state === 'connected' ? input : undefined
    const nextOut = output?.state === 'connected' ? output : undefined
    if (this.input !== nextIn || this.output !== nextOut) {
      this.onDisconnect?.()
      this.clear()
      this.held.clear()
      this.pedal = false
      if (this.input && this.input !== nextIn) {
        this.input.onmidimessage = null
        void this.input.close?.().catch(() => {})
      }
      this.input = nextIn
      this.output = nextOut
      if (this.input)
        this.input.onmidimessage = (e) => {
          if (e.data) this.receive(e.data, e.timeStamp)
        }
    }
    this.change?.()
  }
  receive(data: Uint8Array, stamp: number) {
    const [cmd, p, v] = data,
      kind = cmd & 240
    if (kind === 176 && p === 64) this.pedal = v >= 64
    if (kind === 144 && v) this.press(p, v / 127, stamp)
    if (kind === 128 || (kind === 144 && !v)) this.release(p, stamp)
    if (kind === 176) this.change?.()
  }
  press(p: number, v = 0.8, t = performance.now(), screen = false) {
    const event = { p, v, t }
    this.held.set(p, event)
    if (screen) {
      void this.ctx.resume()
      this.play(p, v, this.now, 0.8)
    }
    this.onKey?.(event, screen)
    this.change?.()
  }
  release(p: number, t = performance.now()) {
    const event = this.held.get(p)
    if (event) event.release = t
    this.held.delete(p)
    this.change?.()
  }
  async warm() {
    await this.ctx.resume()
    if (this.output) return
    this.loading ??= Promise.all(
      Array.from({ length: 15 }, async (_, i) => {
        const p = 24 + i * 6
        const res = await fetch('./piano/' + p + '.m4a')
        this.buffers.set(p, await this.ctx.decodeAudioData(await res.arrayBuffer()))
      }),
    )
      .then(() => {})
      .catch((e) => {
        this.loading = undefined
        throw e
      })
    await this.loading
  }
  play(p: number, v: number, when: number, d: number, repeatAt = Infinity) {
    const from = Math.max(when, this.now),
      end = from + Math.max(0.025, d)
    // Leave room for the damper before restriking a key. In particular, a queued
    // MIDI note-off must not arrive after the next note-on for the same key.
    const gap = Math.min(0.04, (repeatAt - from) * 0.2)
    const until = Math.min(end, repeatAt - gap)
    if (until <= from) return
    this.voices = this.voices.filter((x) => x.until + 0.3 > this.now)
    if (this.output) {
      const { program, velocity } = this.settings.midiPlayback[this.output.id] ?? defaultPlayback
      // The Casio's MIDI receive part has its own tone. Configure channel 1
      // before the first note, without changing the local keyboard or other parts.
      if (program !== null && program !== this.appliedProgram) {
        this.output.send([0xb0, 0, 0])
        this.output.send([0xb0, 32, 0])
        this.output.send([0xc0, program])
      }
      this.appliedProgram = program
      const at = performance.now() + 1000 * (from - this.now)
      const strike = Math.max(1, Math.min(127, Math.round((v * 127 * velocity) / 100)))
      this.output.send([0x90, p, strike], at)
      this.output.send([0x80, p, 0], at + (until - from) * 1000)
      this.voices.push({ p, from, until })
      return
    }
    const key = Math.min(108, Math.max(24, Math.round(p / 6) * 6))
    const buffer = this.buffers.get(key)
    if (!buffer) return
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain()
    source.buffer = buffer
    source.playbackRate.value = 2 ** ((p - key) / 12)
    gain.gain.setValueAtTime(Math.max(0.001, v * 1.35), from)
    gain.gain.setTargetAtTime(0, until, Math.min(0.045, (repeatAt - until) / 4))
    source.connect(gain).connect(this.ctx.destination)
    source.start(from)
    source.stop(until + 0.25)
    this.voices.push({ p, from, until, source })
  }
  click(when: number, strong: boolean) {
    const osc = this.ctx.createOscillator(),
      gain = this.ctx.createGain(),
      t = Math.max(this.now, when)
    osc.frequency.value = strong ? 1200 : 800
    gain.gain.setValueAtTime(0.13, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045)
    osc.connect(gain).connect(this.ctx.destination)
    osc.start(t)
    osc.stop(t + 0.05)
    this.voices = this.voices.filter((x) => x.until + 0.3 > this.now)
    this.voices.push({ p: -1, from: t, until: t + 0.05, source: osc })
  }
  clear() {
    this.appliedProgram = null
    for (const v of this.voices) v.source?.stop()
    if (this.output?.state === 'connected') {
      ;(this.output as MIDIOutput & { clear?(): void }).clear?.()
      this.output.send([176, 64, 0])
      this.output.send([176, 123, 0])
    }
    this.voices = []
  }
}
export const instrument = new Instrument()
export class Transport {
  clock = new PlaybackClock()
  running = false
  pending = false
  position = 0
  seconds = 0
  last = 0
  countdown = 0
  index = 0
  pulseIndex = 0
  timer = 0
  generation = 0
  attempt: Attempt
  pulses: { t: number; accent: boolean }[]
  feedback?: { p: number; good: boolean; at: number }
  captured: Attack[] = []
  private opening?: Attack[]
  private repeatAt: Float64Array
  onEnd?: () => void
  onChange?: () => void
  constructor(
    public score: Score,
    public opts: PracticeSession,
    public audio = instrument,
  ) {
    this.position = opts.start
    this.attempt = new Attempt(score, opts)
    this.pulses = score.bars.flatMap((b) => b.pulse.map((t, i) => ({ t, accent: !i })))
    this.repeatAt = new Float64Array(score.notes.length)
    const next = new Map<number, number>()
    for (let i = score.notes.length - 1; i >= 0; i--) {
      const n = score.notes[i]
      this.repeatAt[i] = next.get(n.p) ?? Infinity
      if (n.t < opts.end && (opts.mode === 'Listen' || !isPracticeTarget(n, opts.hand)))
        next.set(n.p, n.t)
    }
  }
  get limit() {
    return this.opts.mode === 'Learn' ? Math.min(this.attempt.next, this.opts.end) : this.opts.end
  }
  get t() {
    return this.running
      ? Math.max(this.opts.start, Math.min(this.limit, this.clock.at(this.audio.now)))
      : this.position
  }
  async start(count = false, key?: Attack) {
    if (key && this.opening) {
      this.opening.push(key)
      return
    }
    if (this.running || this.pending) return
    const token = ++this.generation
    const opening = key ? [key] : undefined
    this.opening = opening
    this.pending = true
    this.onChange?.()
    try {
      await this.audio.warm()
    } finally {
      this.opening = undefined
      this.pending = false
      this.onChange?.()
    }
    if (token !== this.generation) return
    const a = this.audio
    // A piano start goes directly to the selected hand's first playable note.
    if (opening && isFinite(this.attempt.next)) this.position = this.attempt.next
    const bar = this.score.bars[barAt(this.score, this.position)]
    const { beats } = bar
    const tempo =
      this.score.tempos[Math.max(0, lower(this.score.tempos, this.position + 0.00001) - 1)]
    const beat = countInInterval(bar, tempo.bpm, this.opts.speed)
    const start = opening ? a.now : a.now + 0.035
    if (count) for (let j = 0; j < beats; j++) a.click(start + j * beat, !j)
    this.clock.start(start + (count ? beats * beat : 0), this.position, this.opts.speed)
    this.last = this.clock.origin
    this.index = lower(this.score.notes, this.position)
    this.pulseIndex = lower(this.pulses, this.position)
    this.running = true
    a.onDisconnect = () => this.pause()
    for (const attack of opening ?? []) this.input(attack)
    this.timer = window.setInterval(() => this.tick(beat), 15)
    this.tick(beat)
    this.onChange?.()
  }
  input = (attack: Attack) => {
    if (!this.running || this.opts.mode === 'Listen') return
    const a = this.audio
    const now = a.now
    const wait = this.opts.mode === 'Learn'
    if (wait && now < this.clock.origin) return
    let pos = this.t
    if (!wait) {
      const offset = a.settings.wireless ? a.settings.bluetooth : a.settings.usb
      const stamp = a.ctx.getOutputTimestamp()
      const inputTime =
        !a.output && stamp.contextTime && stamp.performanceTime
          ? stamp.contextTime + (attack.t - stamp.performanceTime - offset) / 1000
          : now - (performance.now() - attack.t + offset) / 1000
      pos = this.clock.at(inputTime)
      if (pos < this.opts.start - (this.clock.rate * this.opts.window) / 1000) return
    }
    this.captured.push(attack)
    const good = this.attempt.input(attack.p, pos)
    if (good !== undefined) this.feedback = { p: attack.p, good, at: now }
    if (wait && good) this.clock.start(now, pos, this.opts.speed)
    this.onChange?.()
  }
  tick(beat: number) {
    const a = this.audio,
      now = a.now
    this.seconds += Math.max(0, now - this.last)
    this.last = Math.max(now, this.last)
    this.countdown = Math.max(0, Math.ceil((this.clock.origin - now) / beat))
    const horizon = Math.min(this.limit, this.clock.at(now + 0.09))
    const { notes, pedal } = this.score
    while (
      this.index < notes.length &&
      notes[this.index].t <= horizon &&
      notes[this.index].t < this.opts.end
    ) {
      const n = notes[this.index++]
      if (this.opts.mode !== 'Listen' && isPracticeTarget(n, this.opts.hand)) continue
      let end = n.t + n.d
      const i = lower(pedal, end)
      for (let k = i - 1; k >= 0; k--)
        if (pedal[k].track === n.track) {
          if (pedal[k].down)
            end = pedal.slice(i).find((x) => x.track === n.track && !x.down)?.t ?? this.opts.end
          break
        }
      a.play(
        n.p,
        n.v,
        this.clock.when(n.t),
        (Math.min(this.opts.end, end) - n.t) / this.clock.rate,
        this.clock.when(this.repeatAt[this.index - 1]),
      )
    }
    while (
      this.pulseIndex < this.pulses.length &&
      this.pulses[this.pulseIndex].t <= horizon &&
      this.pulses[this.pulseIndex].t < this.opts.end
    ) {
      const pulse = this.pulses[this.pulseIndex++]
      if (a.settings.click) a.click(this.clock.when(pulse.t), pulse.accent)
    }
    if (
      this.limit === this.opts.end &&
      this.clock.at(now) >=
        this.opts.end +
          (this.opts.mode === 'Perform' ? (this.opts.window * this.clock.rate) / 1000 : 0)
    ) {
      this.pause()
      this.onEnd?.()
    }
  }
  pause() {
    this.generation++
    if (!this.running) return
    this.position = this.t
    this.running = false
    this.countdown = 0
    window.clearInterval(this.timer)
    this.audio.clear()
    this.audio.onDisconnect = undefined
    this.onChange?.()
  }
}
