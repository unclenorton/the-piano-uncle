import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  Play,
  Pause,
  SkipBack,
  Maximize,
  Repeat2,
  Music2,
  AudioLines,
  Timer,
  CaseSensitive,
  Flag,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react'
import { Display } from './Display'
import { assign, barAt, time, pitchScore, timingScore } from './engine'
import { instrument as audio, Transport, type Attack } from './sound'
import type { Library, Piece, Score, PracticeResult } from './model'
import { editionLabel, label } from './catalog'
import { earnsCredit, suggestedPractice, lessonById, type Lesson } from './course'
import type { PracticeOrigin } from './Learning'
import { describeBar } from './analysis'
import { mappingKey, tipAt, type SongGuidance } from './guidance'
import './practice.css'

type Props = {
  piece: Piece & { score: Score }
  data: Library
  update: (d: Partial<Library>) => void
  configure: (s: Partial<Library['settings']>) => void
  leave: () => void
  origin?: PracticeOrigin
  backLabel: string
  openLesson: (lesson: Lesson) => void
}
type Config = Library['resume'][string]
export function Practice({
  piece,
  data,
  update,
  configure,
  leave,
  origin,
  backLabel,
  openLesson,
}: Props) {
  const { id, score } = piece,
    { settings: s } = data
  const saved = data.resume[id]
  const valid =
    saved &&
    Number.isInteger(saved.from) &&
    saved.from >= 1 &&
    Number.isInteger(saved.to) &&
    saved.to <= score.bars.length &&
    saved.to >= saved.from &&
    saved.speed >= 25 &&
    saved.speed <= 150
  const lesson = origin?.lesson
  const reading = lesson?.topic === 'Sight-reading'
  const [showNames, setShowNames] = useState(false)
  const names = reading ? showNames : s.names
  const [config, setConfig] = useState<Config>(() => {
    const base: Config = {
      mode: 'Listen',
      speed: 100,
      hand: 'Both',
      view: false,
      t: 0,
      loop: false,
      from: 1,
      to: score.bars.length,
      mapping: '',
    }
    if (lesson) return { ...base, mode: 'Learn', view: reading }
    const last = valid ? saved : base
    const passage = origin?.loop
    if (passage && score.bars[passage.bar])
      return {
        ...last,
        mode: 'Learn',
        hand: passage.hand,
        mapping: passage.mapping,
        t: score.bars[passage.bar].t,
        loop: true,
        from: passage.bar + 1,
        to: passage.bar + 1,
      }
    return last
  })
  const [review, setReview] = useState<PracticeResult>(),
    [more, setMore] = useState(false),
    [error, setError] = useState('')
  const [, render] = useState(0)
  const history = useRef(data.history)
  const { mode, hand, speed, view, from, to, loop } = config
  const [stored, setStored] = useState<SongGuidance>()
  const rule = mappingKey(config.mapping)
  const guide = stored?.mapping === rule ? stored : undefined
  useEffect(() => {
    if (!id.startsWith('m-')) return
    let live = true
    void window.piano
      .guidance(id, rule)
      .then((g) => {
        if (live) setStored(g)
      })
      .catch(() => {
        if (live) setError('Guidance could not be loaded.')
      })
    return () => {
      live = false
    }
  }, [id, rule])
  function create(c: Config) {
    const score2 = assign(score, c.mapping)
    const start = c.loop ? score.bars[c.from - 1].t : 0,
      end = c.loop ? score.bars[c.to - 1].end : piece.length
    const t = c.t >= start && c.t < end ? c.t : start
    return new Transport(score2, {
      mode: c.mode,
      speed: c.speed,
      hand: c.hand,
      mapping: c.mapping,
      start: t,
      end,
      window: s.window,
      tight: s.tight,
    })
  }
  const [player, swap] = useState(() => create(config))
  const shortcutConflict = useMemo(() => score.notes.some((n) => n.p >= 21 && n.p <= 24), [score])
  const t = player.t
  const bar = barAt(score, t)
  const hint = guide?.bars[bar]
  const waiting = mode === 'Learn' && player.running && t >= player.attempt.next
  const prompt = mode === 'Learn' ? player.attempt.waiting.map((n) => label(n.p)).join(' + ') : ''
  const refresh = () => render((v) => v + 1)
  const save = (c: Config, result?: PracticeResult) => {
    if (result) history.current = [result, ...history.current]
    const patch: Partial<Library> = { history: history.current }
    if (!lesson && !origin?.loop) patch.resume = { ...data.resume, [id]: c }
    if (lesson && result && earnsCredit(lesson, result)) {
      patch.lessons = {
        ...data.lessons,
        [lesson.id]: { checked: data.lessons[lesson.id]?.checked ?? false, played: true },
      }
    }
    update(patch)
  }
  function resultFor(done: boolean) {
    const r = player.attempt.finish(id, player.seconds, player.t, done)
    // Extras in rests still affect accuracy, but cannot form a playable Learn loop.
    if (r.weak.length) {
      const targets = new Set(player.attempt.notes.map((n) => n.bar))
      r.weak = r.weak.filter((i) => targets.has(i))
    }
    const first = r.weak[0]
    if (first !== undefined)
      r.focus =
        lesson?.id ??
        (hand === 'Both' ? guide?.bars[first]?.lesson : undefined) ??
        describeBar(player.score, first, hand)?.lesson
    return r
  }
  function record(done: boolean) {
    const r = resultFor(done)
    save({ ...config, t: done ? 0 : player.t }, r)
    player.seconds = 0
    return r
  }
  function play(
    p = player,
    withCount = s.count && p.opts.mode !== 'Listen' && p.seconds === 0,
    key?: Attack,
  ) {
    setError('')
    if (p.opts.mode !== 'Listen' && !p.attempt.notes.length) {
      setError('No notes for this hand in the selected passage.')
      return
    }
    void p
      .start(withCount, key)
      .catch(() => setError('Audio could not start. Check playback settings.'))
  }
  function reset(patch: Partial<Config> = {}, run = false, keep = true) {
    player.pause()
    if (keep && player.seconds > 0.25) record(false)
    const next = { ...config, t: 0, ...patch }
    const p = create(next)
    setConfig(next)
    swap(p)
    setReview(undefined)
    setError('')
    if (run) play(p, false)
  }
  function finish(done: boolean) {
    player.pause()
    const r = record(done)
    if (done && loop) {
      reset({}, true, false)
      return
    }
    setReview(r)
  }
  function back() {
    player.pause()
    if (!review) {
      if (player.seconds > 0.25) record(false)
      else save({ ...config, t: player.t })
    }
    leave()
  }
  function toggle() {
    if (player.running) {
      player.pause()
      save({ ...config, t: player.t })
    } else play(player, s.count && player.seconds === 0)
  }
  function seek(n: number) {
    reset({ t: Math.max(0, Math.min(n, piece.length - 0.001)) }, player.running)
  }
  function changeSpeed(speed: number) {
    if (!lesson || mode !== 'Learn') return reset({ speed, t }, player.running)
    // Learn has no timing grade. Reschedule audio without splitting the exercise
    // or dropping the notes already played in a partially completed chord.
    const running = player.running
    const counting = player.countdown > 0
    if (running) player.pause()
    player.opts.speed = speed
    setConfig({ ...config, speed })
    if (running) play(player, counting)
  }
  player.onEnd = () => finish(true)
  player.onChange = refresh
  useEffect(() => {
    void audio.warm().catch(() => setError('Cannot load piano samples.'))
    const timer = setInterval(() => {
      if (player.running) refresh()
    }, 60)
    return () => {
      clearInterval(timer)
      player.onChange = undefined
      player.pause()
    }
  }, [player])
  useEffect(() => {
    function checkpoint() {
      if (review) return
      player.pause()
      const c = { ...config, t: player.t }
      const h = player.seconds > 0.25 ? [resultFor(false), ...history.current] : history.current
      window.piano.checkpoint({
        ...data,
        history: h,
        resume: origin ? data.resume : { ...data.resume, [id]: c },
      })
    }
    function action(code: string) {
      if (code === 'Space') toggle()
      if (code === 'ArrowLeft') seek(score.bars[Math.max(loop ? from - 1 : 0, bar - 1)].t)
      if (code === 'ArrowRight')
        seek(score.bars[Math.min((loop ? to : score.bars.length) - 1, bar + 1)].t)
      if (code === 'KeyF') window.piano.fullscreen()
      if (code === 'KeyR') reset()
    }
    audio.onKey = (attack, screen) => {
      if (review) return
      if (!screen && s.midiShortcuts && !shortcutConflict) {
        const shortcut = ['Space', 'KeyR', 'ArrowLeft', 'ArrowRight'][attack.p - 21]
        if (shortcut) return action(shortcut)
      }
      if (player.running) player.input(attack)
      else if (mode === 'Learn') play(player, false, attack)
    }
    function key(e: KeyboardEvent) {
      if (review) return
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) {
        if (e.code !== 'Space') return
      }
      if (e.code === 'Space') e.preventDefault()
      action(e.code)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('beforeunload', checkpoint)
    return () => {
      audio.onKey = undefined
      window.removeEventListener('keydown', key)
      window.removeEventListener('beforeunload', checkpoint)
    }
  })
  const weak = review?.weak[0]
  const focus = review && !lesson ? suggestedPractice([review], [piece])?.lesson : undefined
  const pct = (n: number | null) => (n === null ? '—' : n + '%')
  const range = (isStart: boolean) => (
    <select
      aria-label={isStart ? 'First measure' : 'Last measure'}
      value={isStart ? from : to}
      onChange={(e) => {
        const v = +e.target.value
        reset({
          loop: true,
          from: isStart ? v : Math.min(from, v),
          to: isStart ? Math.max(v, to) : v,
        })
      }}
    >
      {score.bars.map((_, i) => (
        <option key={i}>{i + 1}</option>
      ))}
    </select>
  )
  return (
    <div className="practice">
      <div className="dragbar" />
      <div className="practiceTop">
        <button onClick={back}>
          <ChevronLeft />
          {backLabel}
        </button>
        <div className="songInfo">
          <h2>{piece.title}</h2>
          <small>
            {piece.composer} · {piece.key} · {piece.bpm} BPM
            {piece.id.startsWith('m-')
              ? ' · Approximate notation'
              : editionLabel(piece)
                ? ' · ' + editionLabel(piece)
                : ''}
          </small>
        </div>
        <div className="switch">
          {(['Listen', 'Learn', 'Perform'] as const).map((v) => (
            <button
              className={mode === v ? 'chosen' : ''}
              key={v}
              onClick={() => reset({ mode: v })}
            >
              {v}
            </button>
          ))}
        </div>
        <button title="Full screen (F)" onClick={() => window.piano.fullscreen()}>
          <Maximize />
        </button>
      </div>
      {piece.goal && (
        <div className="tip">
          <b>{piece.goal}</b> {piece.tip}{' '}
          {piece.fingers && (
            <span>
              {piece.fingers} · Start at {piece.bpm} BPM
            </span>
          )}
        </div>
      )}
      <div className="tools">
        <div className="switch">
          <button
            className={!view ? 'chosen' : ''}
            onClick={() => setConfig({ ...config, view: false })}
          >
            <AudioLines />
            Falling keys
          </button>
          <button
            className={view ? 'chosen' : ''}
            onClick={() => setConfig({ ...config, view: true })}
          >
            <Music2 />
            Sheet music
          </button>
        </div>
        <span className="legend">Left</span>
        <span className="legend right">Right</span>
        <div className="grow" />
        <button
          className={names ? 'chosen' : ''}
          onClick={() => (reading ? setShowNames(!names) : configure({ names: !names }))}
        >
          <CaseSensitive />
          Note names
        </button>
        <button className={s.click ? 'chosen' : ''} onClick={() => configure({ click: !s.click })}>
          <Timer />
          Metronome
        </button>
        <button className={s.count ? 'chosen' : ''} onClick={() => configure({ count: !s.count })}>
          Count-in
        </button>
        {piece.id.startsWith('m-') && (
          <button title="Hand assignments" onClick={() => setMore(!more)}>
            <SlidersHorizontal />
            Tracks
          </button>
        )}
      </div>
      {more && (
        <div className="tools">
          Right hand
          <select
            value={config.mapping.startsWith('track') ? config.mapping : 'split'}
            onChange={(e) => reset({ mapping: e.target.value === 'split' ? '' : e.target.value })}
          >
            <option value="split">Split by pitch</option>
            {score.tracks.map((name, i) => (
              <option key={i} value={'track:' + i}>
                {name}
              </option>
            ))}
          </select>
          {!config.mapping.startsWith('track') && (
            <select
              aria-label="Split key"
              value={config.mapping || 'split:60'}
              onChange={(e) => reset({ mapping: e.target.value })}
            >
              {Array.from({ length: 88 }, (_, i) => (
                <option key={i} value={'split:' + (21 + i)}>
                  {label(21 + i)}
                </option>
              ))}
            </select>
          )}{' '}
          · Remaining notes assigned to left hand
        </div>
      )}
      {guide && (
        <div className="guideStrip">
          <button
            className={s.fingerNumbers ? 'chosen' : ''}
            aria-pressed={s.fingerNumbers}
            onClick={() => configure({ fingerNumbers: !s.fingerNumbers })}
          >
            Fingering
          </button>
          <button
            className={s.showTips ? 'chosen' : ''}
            aria-pressed={s.showTips}
            onClick={() => configure({ showTips: !s.showTips })}
          >
            Tips
          </button>
          {s.showTips && (
            <>
              <span key={bar}>{tipAt(guide, bar) || 'Bar ' + (bar + 1)}</span>
              {hint && (
                <button
                  onClick={() => {
                    back()
                    openLesson(lessonById(hint.lesson))
                  }}
                >
                  {lessonById(hint.lesson).title}
                  <ChevronRight />
                </button>
              )}
              <button onClick={() => reset({ loop: true, from: bar + 1, to: bar + 1 })}>
                <Repeat2 />
                Loop bar {bar + 1}
              </button>
            </>
          )}
        </div>
      )}
      <Display
        player={player}
        view={view}
        names={names}
        guide={s.fingerNumbers ? guide : undefined}
      />
      <div className="status">
        <span>
          {audio.input?.name || 'On-screen piano'}
          {audio.input && s.midiShortcuts && shortcutConflict && ' · Shortcuts off for this piece'}
        </span>
        <strong>
          {error ||
            (player.countdown
              ? 'Count in · ' + player.countdown
              : waiting
                ? 'Play ' + prompt
                : mode === 'Listen'
                  ? 'Listen to the piece'
                  : mode === 'Learn'
                    ? player.running || !prompt
                      ? 'Play at your own pace'
                      : (player.seconds ? 'Resume with ' : 'Start with ') +
                        prompt +
                        ' or press Space'
                    : 'Play in time')}
        </strong>
        <span>
          {mode === 'Listen'
            ? 'Space to play / pause'
            : player.attempt.hits.size + ' correct · ' + player.attempt.extra + ' extra'}
        </span>
      </div>
      <div className="controls">
        <div className="timeline">
          <span>{time(t)}</span>
          <input
            aria-label="Seek"
            type="range"
            min={loop ? score.bars[from - 1].t : 0}
            max={player.opts.end}
            step=".01"
            value={t}
            onChange={(e) => seek(+e.target.value)}
            onPointerDown={(e) => e.currentTarget.blur()}
          />
          <span>{time(piece.length)}</span>
        </div>
        <div className="deck">
          <div className="flex items-center gap-2">
            <select
              aria-label="Hands"
              value={hand}
              onChange={(e) => reset({ hand: e.target.value as Config['hand'] })}
            >
              <option value="Both">Both hands</option>
              <option>Left</option>
              <option>Right</option>
            </select>
            <select aria-label="Speed" value={speed} onChange={(e) => changeSpeed(+e.target.value)}>
              {Array.from({ length: 26 }, (_, i) => (
                <option key={i} value={25 + 5 * i}>
                  {25 + 5 * i}%
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-center items-center gap-4">
            <button title="Restart (R)" onClick={() => reset({}, player.running)}>
              <SkipBack />
            </button>
            <button
              className="play"
              disabled={player.pending}
              aria-label={player.running ? 'Pause' : 'Play'}
              onClick={toggle}
            >
              {player.running ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <button
              title="Finish session"
              disabled={!player.seconds && !player.running}
              onClick={() => finish(false)}
            >
              <Flag />
            </button>
          </div>
          <div className="flex gap-1 items-center justify-end">
            <span className="mr-2">
              Bar {bar + 1} / {score.bars.length}
            </span>
            <button
              title="Loop measures"
              className={loop ? 'chosen' : ''}
              onClick={() => reset({ loop: !loop })}
            >
              <Repeat2 />
            </button>
            {range(true)} – {range(false)}
          </div>
        </div>
      </div>
      {review && (
        <div className="shade">
          <section className="review">
            <div className="caption">
              {mode} · {hand} {hand === 'Both' ? 'hands' : 'hand'} · {speed}% ·{' '}
              {time(review.seconds)}
            </div>
            <h2>{piece.title}</h2>
            {mode !== 'Listen' ? (
              <>
                <div className="stats">
                  <span>
                    {pct(pitchScore(review))}
                    <small>Pitch accuracy</small>
                  </span>
                  {mode === 'Perform' && (
                    <span>
                      {pct(timingScore(review))}
                      <small>On time</small>
                    </span>
                  )}
                  <span>
                    {review.correct} / {review.expected}
                    <small>Notes matched</small>
                  </span>
                </div>
                <p>
                  {review.expected - review.correct} missed · {review.extra}{' '}
                  {mode === 'Learn' ? 'retries' : 'unexpected'}
                  {mode === 'Perform'
                    ? ' · ' + review.early + ' early · ' + review.late + ' late'
                    : ''}
                </p>
                {weak !== undefined && (
                  <p>
                    Practice measures{' '}
                    {review.weak
                      .slice(0, 4)
                      .map((i) => i + 1)
                      .join(', ')}{' '}
                    next.
                  </p>
                )}
              </>
            ) : (
              <p>Try Learn mode to practice at your own pace.</p>
            )}
            {lesson && (
              <p>
                {earnsCredit(lesson, review)
                  ? 'Playing task complete.'
                  : 'Finish the entire exercise in Learn with all notes to complete the task.'}
              </p>
            )}
            {focus && (
              <button className="light mt-4" onClick={() => openLesson(focus)}>
                Study {focus.title}
                <ChevronRight />
              </button>
            )}
            <div className="flex items-center gap-2 mt-5">
              {weak !== undefined && (
                <button
                  className="primary"
                  onClick={() => reset({ loop: true, from: weak + 1, to: weak + 1 }, false, false)}
                >
                  Loop bar {weak + 1}
                </button>
              )}
              <button
                className="light"
                onClick={() => reset(mode === 'Listen' ? { mode: 'Learn' } : {}, false, false)}
              >
                {mode === 'Listen' ? 'Learn' : 'Try again'}
              </button>
              <button className="light" onClick={back}>
                {backLabel}
                <ChevronRight />
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
