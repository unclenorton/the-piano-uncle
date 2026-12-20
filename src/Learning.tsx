import { lazy, Suspense, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Ear,
  Piano,
  Repeat2,
} from 'lucide-react'
import { completed, lessons, nextLesson, suggestedPractice, type Lesson } from './course'
import { concepts, stages } from './concepts'
import { label } from './catalog'
import { Landscape } from './Landscape'
import { useAudition } from './Audition'
import type { Library, Piece, PracticeResult } from './model'
import './learning.css'
const Sheet = lazy(() => import('./Sheet'))

export type PracticeOrigin = {
  lesson?: Lesson
  loop?: { bar: number; hand: PracticeResult['hand']; mapping: string }
}
type Props = {
  data: Library
  pieces: Piece[]
  current?: Lesson
  select: (lesson?: Lesson) => void
  update: (patch: Partial<Library>) => void
  launch: (piece: Piece, origin?: PracticeOrigin) => void
}
export function Learning(props: Props) {
  const { current, data, pieces, select, launch } = props
  if (current) return <LessonPage key={current.id} {...props} lesson={current} />
  const next = nextLesson(data)
  const suggestion = suggestedPractice(data.history, pieces)
  const count = lessons.filter((l) => completed(data, l.id)).length
  return (
    <div className="learning">
      <section className="feature">
        <Landscape wide seed={(next?.exercise.art ?? 0) + 3} />
        <div className="relative">
          <div className="caption flex items-center gap-2">
            <BookOpen /> {count} of {lessons.length} lessons complete
          </div>
          <h2>{next?.title ?? 'Course complete'}</h2>
          <p>
            {next
              ? stages[next.stage] + ' · ' + next.topic
              : 'Revisit any lesson to keep practicing.'}
          </p>
          {next && (
            <button className="primary mt-5" onClick={() => select(next)}>
              {data.lastLesson ? 'Continue learning' : 'Start learning'} <ArrowRight />
            </button>
          )}
        </div>
      </section>
      {suggestion && (
        <section className="studyCard suggested">
          <div className="grow">
            <div className="caption">Recommended practice</div>
            <strong>
              {suggestion.piece.title} · Bar {suggestion.bar + 1}
            </strong>
          </div>
          <button className="light" onClick={() => select(suggestion.lesson)}>
            <BookOpen />
            {suggestion.lesson.title}
          </button>
          <button className="light" onClick={() => launch(suggestion.piece, { loop: suggestion })}>
            <Repeat2 />
            Loop bar {suggestion.bar + 1}
          </button>
        </section>
      )}
      <div className="mt-8 mb-4">
        <h2>Your course</h2>
        <p>Follow the stages from top to bottom in each column, or choose any lesson.</p>
      </div>
      <div className="courseGrid">
        <div className="caption">Topic</div>
        {stages.map((s) => (
          <div className="caption" key={s}>
            {s}
          </div>
        ))}
        {concepts.map((topic) => {
          const group = lessons.filter((l) => l.topic === topic)
          const done = group.filter((l) => completed(data, l.id)).length
          return (
            <div className="contents" key={topic}>
              <div className="topic">
                <strong>{topic}</strong>
                <small>{done} of 4 complete</small>
                <progress aria-label={topic} max={4} value={done} />
              </div>
              {group.map((l) => (
                <button
                  key={l.id}
                  onClick={() => select(l)}
                  className={completed(data, l.id) ? 'done' : l === next ? 'next' : ''}
                >
                  <span>
                    {completed(data, l.id) ? (
                      <Check />
                    ) : (
                      String(lessons.indexOf(l) + 1).padStart(2, '0')
                    )}
                  </span>
                  {l.title}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Illustration({ lesson, t }: { lesson: Lesson; t: number }) {
  const notes = lesson.demo.notes
  const low = Math.floor(Math.min(...notes.map((n) => n.p)) / 12) * 12
  const high = Math.max(low + 12, Math.ceil(Math.max(...notes.map((n) => n.p)) / 12) * 12)
  const positions = new Map<number, number>()
  let x = 0
  const keys = Array.from({ length: high - low + 1 }, (_, i) => {
    const p = low + i
    const black = [1, 3, 6, 8, 10].includes(p % 12)
    const left = black ? x - 12 : x
    if (!black) x += 40
    positions.set(p, left)
    return { p, black }
  }).sort((a, b) => Number(a.black) - Number(b.black))
  const times = [...new Set(notes.map((n) => n.t))]
  return (
    <div className="illustration">
      <svg viewBox={'0 0 ' + x + ' 112'} role="img" aria-label="Example on the keyboard">
        {keys.map(({ p, black }) => {
          const active = notes.some((n) => n.p === p && t >= n.t && t < n.t + n.d)
          const fill = active
            ? '#efb56e'
            : notes.some((n) => n.p === p)
              ? black
                ? '#467969'
                : '#d7e9db'
              : black
                ? '#25352f'
                : '#fffefa'
          return (
            <g key={p} transform={'translate(' + positions.get(p) + ',0)'}>
              <rect
                width={black ? 24 : 40}
                height={black ? 65 : 110}
                rx="4"
                stroke="#b4b9ae"
                fill={fill}
              />
              {!black && (
                <text x="20" y="96" textAnchor="middle" fill="#314238" fontSize="12">
                  {label(p)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <div className="flex flex-wrap gap-2 justify-center mt-3">
        {times.map((time) => (
          <span
            key={time}
            className={notes.some((n) => n.t === time && t >= time && t < time + n.d) ? 'lit' : ''}
          >
            {notes
              .filter((n) => n.t === time)
              .map((n) => label(n.p))
              .join(' + ')}
          </span>
        ))}
      </div>
    </div>
  )
}

function LessonPage({ lesson: l, data, update, launch, select }: Props & { lesson: Lesson }) {
  const { button, player, error, heard } = useAudition(l.demo)
  const [choice, pick] = useState<number>()
  const state = data.lessons[l.id] ?? { checked: false, played: false }
  const ear = l.topic === 'Ear training'
  const hidden = ear && choice !== l.answer
  const done = completed(data, l.id)
  const next =
    lessons.slice(lessons.indexOf(l) + 1).find((v) => !completed(data, v.id)) ?? nextLesson(data)
  return (
    <div className="learning">
      <button className="flex gap-2 mb-5" onClick={() => select()}>
        <ArrowLeft /> All lessons
      </button>
      <div className="caption">
        {stages[l.stage]} · {l.topic} · Lesson {lessons.indexOf(l) + 1} of 32
      </div>
      <h2 className="mt-2">{l.title}</h2>
      <p className="lessonText">{l.text}</p>
      <section className="studyCard">
        <div className="flex items-center justify-between mb-3">
          <strong>{ear ? 'Listen closely' : 'Musical example'}</strong>
          {button}
        </div>
        {error && <p role="alert">Check your playback settings and try again.</p>}
        {hidden ? (
          <div className="earPrompt">
            <Ear />
            {heard
              ? 'Replay it or try the check below.'
              : 'Listen to the example to try the check.'}
          </div>
        ) : l.topic === 'Sight-reading' || l.topic === 'Rhythm' ? (
          <div className="studyScore">
            <Suspense fallback="Preparing score…">
              <Sheet player={player} names={false} />
            </Suspense>
          </div>
        ) : (
          <Illustration lesson={l} t={player.running ? player.t : -1} />
        )}
      </section>
      <section className="studyCard">
        <div className="caption flex gap-2 items-center">
          {state.checked && <Check />} Concept check {state.checked && '· Passed'}
        </div>
        <h3>{l.question}</h3>
        <div className="flex gap-2 flex-wrap">
          {l.choices.map((value, i) => (
            <button
              key={value}
              disabled={ear && !heard}
              onClick={() => {
                pick(i)
                if (i === l.answer && !state.checked)
                  update({ lessons: { ...data.lessons, [l.id]: { ...state, checked: true } } })
              }}
              className={
                'light ' +
                (choice === i ? (choice === l.answer ? 'rightAnswer' : 'wrongAnswer') : '')
              }
            >
              {value}
            </button>
          ))}
        </div>
        <div role="status">
          {choice !== undefined && (
            <p>
              {choice === l.answer
                ? 'Correct. ' + l.explanation
                : ear
                  ? 'Try again. Listen for the change between the sounds.'
                  : 'Try again. ' + l.explanation}
            </p>
          )}
        </div>
      </section>
      <section className="studyCard">
        <div className="caption flex gap-2 items-center">
          {state.played && <Check />} Playing task {state.played && '· Complete'}
        </div>
        <h3>{l.task}</h3>
        <p>Finish the whole exercise in Learn at any speed. You can retry as often as you like.</p>
        <button className="primary mt-4" onClick={() => launch(l.exercise, { lesson: l })}>
          <Piano /> {state.played ? 'Play again' : 'Play exercise'}
        </button>
      </section>
      {done && (
        <section className="studyCard suggested">
          <strong className="grow">Lesson complete</strong>
          <button className="primary" onClick={() => select(next)}>
            {next ? 'Next lesson' : 'Review course'}
            <ArrowRight />
          </button>
        </section>
      )}
      <h3>Put it into practice</h3>
      {l.related.map((piece) => (
        <button className="session" key={piece.id} onClick={() => launch(piece)}>
          <span>
            {piece.title}
            <small>
              {piece.skill} · {piece.level}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
}
