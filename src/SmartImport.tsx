import { useEffect, useState, useRef } from 'react'
import { applyReviews, reapplyOffline, type Provider } from './ai'
import { Check, ChevronLeft, ChevronRight, RotateCcw, Sparkles } from 'lucide-react'
import { useAudition } from './Audition'
import { barNotes } from './analysis'
import { lessonById } from './course'
import { label } from './catalog'
import { assign } from './engine'
import { mappingKey, fingerAt, tipAt, type Analysis, type SongGuidance } from './guidance'
import type { Piece, Score } from './model'
import './smart.css'

type Props = { piece: Piece & { score: Score }; mapping: string; close: (saved: boolean) => void }
export function SmartImport({ piece, mapping, close }: Props) {
  const [analysis, setAnalysis] = useState<Analysis>()
  const [draft, setDraft] = useState<SongGuidance>()
  const [existing, setExisting] = useState(false)
  const [bar, jump] = useState(0)
  const [error, report] = useState('')
  const [saving, setSaving] = useState(false)
  const [provider, setProvider] = useState<Provider>()
  const [pending, setPending] = useState(false)
  const [feedback, tell] = useState('')
  const reviewing = useRef(false)
  useEffect(() => {
    void window.piano
      .aiSettings()
      .then(setProvider)
      .catch(() => tell('Could not load AI settings.'))
    return () => {
      if (reviewing.current) void window.piano.cancelAI()
    }
  }, [])
  async function askAI(local: Analysis) {
    reviewing.current = true
    setPending(true)
    tell('')
    try {
      const reply = await window.piano.reviewAI(local.passages.map((p) => p.excerpt))
      if ('error' in reply) tell(reply.error + ' Your draft is unchanged.')
      else if ('cancelled' in reply || !reviewing.current)
        tell('Review cancelled. Your draft is unchanged.')
      else {
        setDraft((g) => g && applyReviews(g, local, reply.reviews))
        jump(reply.reviews[0].bar)
        tell(
          'AI reviewed bars ' +
            reply.reviews.map((r) => r.bar + 1).join(', ') +
            '. Your edits are kept. Save to keep this review.',
        )
      }
    } catch {
      tell('AI review unavailable. Your draft is unchanged.')
    } finally {
      reviewing.current = false
      setPending(false)
    }
  }
  const [score] = useState(() => assign(piece.score, mapping))
  const rule = mappingKey(mapping)
  useEffect(() => {
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    let active = true
    const timeout = setTimeout(() => {
      worker.terminate()
      if (active) report('Analysis timed out. You can still practice this piece.')
    }, 60000)
    const stored = window.piano.guidance(piece.id, rule)
    const fresh = new Promise<Analysis>((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.error ? reject() : resolve(data))
      worker.onerror = () => reject()
      worker.postMessage({ score: piece.score, mapping: rule })
    })
    void Promise.all([stored, fresh])
      .then(([prior, local]) => {
        if (!active) return
        setAnalysis(local)
        setExisting(!!prior)
        setDraft(prior ?? local.guide)
      })
      .catch(() => {
        if (active) report('Could not prepare guidance. Your library copy is unchanged.')
      })
      .finally(() => {
        clearTimeout(timeout)
        worker.terminate()
      })
    return () => {
      active = false
      worker.terminate()
      clearTimeout(timeout)
    }
  }, [piece, rule])
  async function save() {
    if (!draft) return
    setSaving(true)
    try {
      await window.piano.saveGuidance(piece.id, draft)
      close(true)
    } catch {
      report('Could not save guidance. Try again.')
      setSaving(false)
    }
  }
  const hands = rule.startsWith('track:')
    ? 'Right hand on ' + score.tracks[+rule.slice(6)]
    : 'Split at ' + label(+rule.slice(6))
  return (
    <div className="smart">
      <div className="dragbar" />
      <div className="smartHead">
        <div className="min-w-0 grow">
          <div className="caption flex items-center gap-2">
            <Sparkles />
            Smart Import
          </div>
          <h2 className="truncate">{piece.title}</h2>
        </div>
        <button className="light" disabled={saving} onClick={() => close(false)}>
          {draft ? 'Discard changes' : 'Cancel'}
        </button>
        <button className="primary" disabled={!draft || saving || pending} onClick={save}>
          <Check />
          Save guidance
        </button>
      </div>
      {error && <div role="alert">{error}</div>}
      {draft && analysis ? (
        <div className="smartBody">
          <div className="studyCard">
            <div className="flex items-center justify-between mb-4">
              <h2>Measure review</h2>
              <div className="flex items-center gap-2">
                <button
                  className="light"
                  aria-label="Previous measure"
                  disabled={!bar}
                  onClick={() => jump(bar - 1)}
                >
                  <ChevronLeft />
                </button>
                <select
                  aria-label="Review measure"
                  value={bar}
                  onChange={(e) => jump(+e.target.value)}
                >
                  {score.bars.map((_, i) => (
                    <option key={i} value={i}>
                      Bar {i + 1} of {score.bars.length}
                    </option>
                  ))}
                </select>
                <button
                  className="light"
                  aria-label="Next measure"
                  disabled={bar === score.bars.length - 1}
                  onClick={() => jump(bar + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <MeasureEditor key={bar} {...{ score, bar, draft, setDraft }} />
          </div>
          <div className="smartSide">
            <section className="studyCard">
              <div className="caption flex items-center gap-2">
                <Sparkles />
                Optional AI review
              </div>
              {provider ? (
                <>
                  <h3>{provider.model}</h3>
                  <p>{provider.url}</p>
                  {!analysis.passages.length ? (
                    <p>No passages fit the AI review size limit.</p>
                  ) : pending ? (
                    <button
                      className="light mt-3"
                      onClick={() => {
                        reviewing.current = false
                        void window.piano.cancelAI()
                      }}
                    >
                      Cancel review
                    </button>
                  ) : (
                    <button className="light mt-3" onClick={() => askAI(analysis)}>
                      Review with AI
                    </button>
                  )}
                </>
              ) : (
                <p className="mt-2">
                  Add a provider in Settings to review selected passages. Offline suggestions are
                  ready to use.
                </p>
              )}
              {feedback && (
                <p role="status" className="mt-3">
                  {feedback}
                </p>
              )}
            </section>
            <section className="studyCard">
              <div className="caption">{existing ? 'Saved guidance' : 'Offline analysis'}</div>
              <h3>{hands}</h3>
              <p>
                Finger 1 is the thumb. A blank leaves the choice to you. Change hand assignments in
                practice, then reopen Smart Import for that mapping.
              </p>
              {analysis.passages.length > 0 && (
                <>
                  <h3>Focus passages</h3>
                  {analysis.passages.map(({ excerpt: e }) => (
                    <button className="session" key={e.start} onClick={() => jump(e.start)}>
                      <span>
                        Bar {e.start + 1}
                        {e.end !== e.start ? '–' + (e.end + 1) : ''}
                        <small>{lessonById(e.lessons[0]).title}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                </>
              )}
              <button
                className="light mt-4"
                disabled={pending}
                onClick={() => {
                  setDraft(reapplyOffline(draft, analysis))
                  setExisting(false)
                  tell('')
                }}
              >
                <RotateCcw />
                Reapply offline suggestions
              </button>
              <small>Your edits are kept. The original MIDI stays unchanged.</small>
            </section>
          </div>
        </div>
      ) : (
        !error && (
          <div className="empty" role="status">
            Analyzing hand positions and musical patterns…
          </div>
        )
      )}
    </div>
  )
}

function MeasureEditor({
  score,
  bar,
  draft,
  setDraft,
}: {
  score: Score
  bar: number
  draft: SongGuidance
  setDraft: (g: SongGuidance) => void
}) {
  const measure = score.bars[bar]
  const { button, error, player } = useAudition(score, measure.t, measure.end)
  const notes = barNotes(score, bar)
  const hint = draft.bars[bar]
  const { tips, fingers } = draft.edits
  const [page, setPage] = useState(0)
  function setFinger(id: string, value: number | null | undefined) {
    const next = { ...fingers }
    if (value === undefined) delete next[id]
    else next[id] = value
    setDraft({ ...draft, edits: { tips, fingers: next } })
  }
  return (
    <>
      <div className="flex items-center justify-between">
        <strong>{notes.length} playable notes</strong>
        {button}
      </div>
      {error && <p role="alert">Check your audio settings.</p>}
      <h3>
        <label htmlFor="practice-tip">Practice note</label>
      </h3>
      <textarea
        id="practice-tip"
        rows={3}
        maxLength={600}
        value={tipAt(draft, bar)}
        onChange={(e) => {
          setDraft({ ...draft, edits: { fingers, tips: { ...tips, [bar]: e.target.value } } })
        }}
      />
      <div className="flex items-center justify-between mb-4">
        <small>{hint && 'Related lesson · ' + lessonById(hint.lesson).title}</small>
        {Object.hasOwn(tips, bar) && (
          <button
            className="restoreHint"
            onClick={() => {
              const next = { ...tips }
              delete next[bar]
              setDraft({ ...draft, edits: { tips: next, fingers } })
            }}
          >
            Reset note
          </button>
        )}
      </div>
      <div className="digitRow caption">
        <span>Offset</span>
        <span>Hand</span>
        <span>Note</span>
        <span>Finger</span>
      </div>
      {notes.slice(page * 48, (page + 1) * 48).map((n, i) => {
        const id = n.id!
        return (
          <div
            key={id}
            className={
              'digitRow ' +
              (player.running && n.t <= player.t && n.t + n.d > player.t ? 'sounding' : '')
            }
          >
            <span>{(n.t - measure.t).toFixed(2)}s</span>
            <span className={'legend ' + (n.hand === 'Right' ? 'right' : '')}>{n.hand}</span>
            <strong>{label(n.p)}</strong>
            <select
              aria-label={'Finger for ' + label(n.p) + ' note ' + (page * 48 + i + 1)}
              value={fingerAt(draft, id) ?? ''}
              onChange={(e) => setFinger(id, e.target.value ? +e.target.value : null)}
            >
              <option value="">—</option>
              {[1, 2, 3, 4, 5].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            {Object.hasOwn(fingers, id) && (
              <button title="Reset finger" onClick={() => setFinger(id, undefined)}>
                <RotateCcw />
              </button>
            )}
          </div>
        )
      })}
      {notes.length > 48 && (
        <div className="flex gap-2 mt-4">
          <button className="light" onClick={() => setPage(page - 1)} disabled={!page}>
            Previous notes
          </button>
          <button
            className="light"
            onClick={() => setPage(page + 1)}
            disabled={(page + 1) * 48 >= notes.length}
          >
            Next notes
          </button>
        </div>
      )}
    </>
  )
}
