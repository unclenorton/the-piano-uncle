import { useEffect, useState } from 'react'
import { Headphones, Square } from 'lucide-react'
import { Transport } from './sound'
import type { Score } from './model'

// A disposable Listen transport. Previews never create practice attempts in the library.
export function useAudition(score: Score, start = 0, end = score.bars.at(-1)!.end) {
  const [player] = useState(
    () =>
      new Transport(score, {
        mode: 'Listen',
        start,
        end,
        speed: 100,
        hand: 'Both',
        mapping: '',
        window: 150,
        tight: 60,
      }),
  )
  const [error, setError] = useState(false)
  const [, tick] = useState(0)
  const [heard, setHeard] = useState(false)
  useEffect(() => {
    const update = () => tick((n) => n + 1)
    player.onChange = update
    player.onEnd = () => {
      player.position = start
      setHeard(true)
      update()
    }
    const timer = setInterval(() => {
      if (player.running) update()
    }, 50)
    return () => {
      clearInterval(timer)
      player.onChange = undefined
      player.onEnd = undefined
      player.pause()
    }
  }, [player, start])
  function play() {
    setError(false)
    if (player.running) {
      player.pause()
      player.position = start
    } else void player.start().catch(() => setError(true))
  }
  const button = (
    <button disabled={player.pending} className="light" onClick={play}>
      {player.running ? (
        <>
          <Square /> Stop
        </>
      ) : (
        <>
          <Headphones /> {heard ? 'Replay' : 'Listen'}
        </>
      )}
    </button>
  )
  return { player, button, error, heard }
}
