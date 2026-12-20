import { expect, test, vi } from 'vitest'
import { catalog } from '../src/catalog'
import { initial, library } from '../src/model'

test('existing profiles keep device tone and MIDI touch by default', () => {
  const { midiPlayback, ...settings } = initial.settings
  expect(library.parse({ ...initial, settings }).settings.midiPlayback).toEqual({})
})

test('playback touch stays in the MIDI range and does not affect live input', async () => {
  vi.stubGlobal(
    'AudioContext',
    class {
      currentTime = 0
    },
  )
  try {
    const { Instrument } = await import('../src/sound')
    const piano = new Instrument()
    const send = vi.fn()
    piano.output = { id: 'keys', send } as unknown as MIDIOutput
    piano.settings = {
      ...initial.settings,
      output: 'keys',
      midiPlayback: { keys: { program: null, velocity: 120 } },
    }
    piano.receive(new Uint8Array([144, 60, 80]), 0)
    expect(piano.held.get(60)?.v).toBe(80 / 127)
    expect(send).not.toHaveBeenCalled()
    piano.play(60, 1, 0, 1)
    piano.settings.midiPlayback.keys.velocity = 50
    piano.play(62, 1 / 127, 1, 1)
    expect(send.mock.calls.map(([bytes]) => bytes)).toEqual([
      [144, 60, 127],
      [128, 60, 0],
      [144, 62, 1],
      [128, 62, 0],
    ])
  } finally {
    vi.unstubAllGlobals()
  }
})

// Exercise the real transport and instrument with a controllable audio clock.
test.each([25, 100, 150])(
  'Ode to Joy releases repeated keys before the next attack at %i%%',
  async (speed) => {
    let now = 0
    vi.stubGlobal(
      'AudioContext',
      class {
        get currentTime() {
          return now
        }
      },
    )
    vi.stubGlobal('window', { setInterval: () => 1, clearInterval: () => {} })
    vi.spyOn(performance, 'now').mockImplementation(() => now * 1000)
    try {
      const { Instrument, Transport } = await import('../src/sound')
      const piano = new Instrument()
      piano.settings = initial.settings
      const events: { note: number; time: number; on: boolean }[] = []
      piano.output = {
        send: ([cmd, note]: number[], time: number) => events.push({ note, time, on: cmd === 144 }),
      } as unknown as MIDIOutput
      vi.spyOn(piano, 'warm').mockResolvedValue()
      const piece = catalog.find((p) => p.title === 'Ode to Joy')!
      const score = piece.score!
      const player = new Transport(
        score,
        {
          speed,
          start: 0,
          end: piece.length,
          hand: 'Both',
          mode: 'Listen',
          window: 150,
          tight: 60,
          mapping: '',
        },
        piano,
      )
      await player.start()
      while (player.running && now < 400) {
        now += 0.015
        player.tick(1)
      }
      expect(events).toHaveLength(score.notes.length * 2)
      const releases = new Map<number, number>()
      for (const event of events) {
        if (event.on) expect(event.time).toBeGreaterThan(releases.get(event.note) ?? -1)
        else releases.set(event.note, event.time)
      }
      const bar14 = player.clock.when(score.bars[13].t) * 1000
      const g = events.filter((e) => e.note === 67)
      const index = g.findIndex((e) => e.on && Math.abs(e.time - bar14) < 1)
      expect(g[index - 1].on).toBe(false)
      expect(bar14 - g[index - 1].time).toBeCloseTo(40)
    } finally {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)
