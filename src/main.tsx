import { createRoot } from 'react-dom/client'
import { useEffect, useState, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  LibraryBig,
  GraduationCap,
  BookOpen,
  ChartNoAxesColumn,
  Settings2,
  Heart,
  Folder,
  Plus,
  Piano,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Search,
  Upload,
  Play,
  Pause,
  SlidersHorizontal,
  Ellipsis,
  X,
  Music,
  History,
  ArrowDownToLine,
  RotateCcw,
  KeyboardMusic,
  FileMusic,
  Check,
  Headphones,
} from 'lucide-react'
import { catalog, editionLabel, label, levels, manifest } from './catalog'
import { instrument, Transport } from './sound'
import { casioTones, defaultPlayback, initial } from './model'
import type { Library, MidiPlayback, Piece, Song, PracticeResult } from './model'
import { pitchScore, timingScore, time, condition } from './engine'
import { ready, importFile } from './files'
import { Landscape } from './Landscape'
import { Practice } from './Practice'
import { Learning, type PracticeOrigin } from './Learning'
import { SmartImport } from './SmartImport'
import { AISettings } from './AISettings'
import { lessons, type Lesson } from './course'
import '@fontsource-variable/inter/index.css'
import '@fontsource/dm-serif-display/latin-400.css'
import './style.css'

type Active = Awaited<ReturnType<typeof ready>>
export function Modal({
  children,
  close,
  title,
}: {
  children: ReactNode
  close: () => void
  title: string
}) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    el.current?.showModal()
  }, [])
  return (
    <dialog
      ref={el}
      onCancel={close}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="modal">
        <div className="flex items-center justify-between mb-4">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
const rate = (n: number | null) => (n === null ? '—' : n + '%')
const views = ['Library', 'Guided Learning', 'Exercises', 'Progress', 'Settings']
const nav = [LibraryBig, GraduationCap, BookOpen, ChartNoAxesColumn, Settings2]
const filters = ['composer', 'level', 'genre', 'key', 'skill'] as const
const empty = { composer: '', level: '', genre: '', key: '', skill: '' }
function App() {
  const [loaded, setLoaded] = useState(false)
  const [data, set] = useState<Library>(initial),
    [imports, setImports] = useState<Song[]>([]),
    [page, go] = useState('Library')
  const current = useRef(data)
  const [study, setStudy] = useState<Lesson>()
  const [origin, setOrigin] = useState<PracticeOrigin>()
  const [smart, setSmart] = useState<Active>()
  const smartPicker = useRef(false)
  const importOptions = useRef<HTMLDetailsElement>(null)
  const [active, setActive] = useState<Active>(),
    [query, search] = useState(''),
    [filter, choose] = useState(empty),
    [show, expand] = useState(false)
  const [notice, say] = useState(''),
    [modal, open] = useState(''),
    [menu, select] = useState<Piece>(),
    [tab, setTab] = useState('All pieces')
  const [playing, setPlaying] = useState(''),
    [drag, setDrag] = useState(false),
    [, refresh] = useState(0)
  const preview = useRef<Transport | null>(null),
    picker = useRef<HTMLInputElement>(null),
    request = useRef(0)
  const songs: Piece[] = [...catalog, ...imports]
  const playable = [...songs, ...lessons.map((l) => l.exercise)]
  const settings = data.settings
  function update(patch: Partial<Library>) {
    const next = { ...current.current, ...patch }
    current.current = next
    set(next)
    void window.piano.save(next).catch(() => say('Could not save your library.'))
  }
  function configure(patch: Partial<Library['settings']>) {
    const s = { ...current.current.settings, ...patch }
    update({ settings: s })
    instrument.route(s)
  }
  useEffect(() => {
    window.piano
      .load()
      .then(({ data, imports }) => {
        current.current = data
        set(data)
        setImports(imports)
        setLoaded(true)
        instrument.change = () => refresh((n) => n + 1)
        void instrument.connect(data.settings)
      })
      .catch(() => say('Could not read your local library. Restart to retry.'))
  }, [])
  useEffect(() => {
    if (notice && loaded) {
      const id = setTimeout(() => say(''), 4500)
      return () => clearTimeout(id)
    }
  }, [notice])
  function stop() {
    request.current++
    preview.current?.pause()
    setPlaying('')
  }
  function navigate(p: string) {
    stop()
    if (importOptions.current) importOptions.current.open = false
    setStudy(undefined)
    go(p)
    setTab('All pieces')
    search('')
    choose(empty)
    expand(false)
    select(undefined)
    open('')
    document.querySelector('main')?.scrollTo(0, 0)
  }
  function showLesson(lesson?: Lesson) {
    navigate('Guided Learning')
    setStudy(lesson)
    if (lesson) update({ lastLesson: lesson.id })
  }
  async function launch(piece: Piece, listen = false, options?: PracticeOrigin) {
    stop()
    if (listen && piece.id === playing) return
    const req = request.current
    try {
      const song = await ready(piece)
      if (req !== request.current) return
      if (listen) {
        const t = new Transport(song.score, {
          mode: 'Listen',
          speed: 100,
          hand: 'Both',
          start: 0,
          end: song.id.startsWith('m-') ? Math.min(30, song.length) : song.length,
          window: 150,
          tight: 60,
          mapping: '',
        })
        preview.current = t
        t.onEnd = stop
        t.onChange = () => {
          if (!t.running && !t.pending) setPlaying('')
        }
        await t.start()
        if (t.running) setPlaying(piece.id)
        return
      }
      select(undefined)
      if (!piece.id.startsWith('lesson-'))
        update({ recent: [piece.id, ...current.current.recent.filter((id) => id !== piece.id)] })
      setOrigin(options)
      setActive(song)
    } catch (e) {
      say(String(e))
    }
  }
  async function reviewImport(piece: Piece) {
    stop()
    modalClose()
    const req = request.current
    try {
      const readyPiece = await ready(piece)
      if (req === request.current) setSmart(readyPiece)
    } catch (e) {
      say(String(e))
    }
  }
  function chooseImport(analyze: boolean) {
    if (!picker.current) return
    if (importOptions.current) importOptions.current.open = false
    smartPicker.current = analyze
    picker.current.multiple = !analyze
    picker.current.click()
  }
  async function files(files: File[], analyze = false) {
    if (!files.length) return
    navigate('Library')
    const importRequest = request.current
    setTab('Imported')
    for (const file of files) {
      try {
        const song = await importFile(file)
        setImports((items) => (items.some((x) => x.id === song.id) ? items : [song, ...items]))
        if (analyze && importRequest === request.current)
          await reviewImport(imports.find((s) => s.id === song.id) ?? song)
        else say('In your library · ' + song.title)
      } catch (e) {
        say(file.name + ' · ' + String(e))
      }
    }
  }
  const byId = (id: string) => songs.find((s) => s.id === id)
  const recent = data.recent.map(byId).filter((s): s is Piece => !!s)
  const collection = data.collections.find((c) => '@' + c.name === page)
  const librarySongs = songs.filter((s) => !s.goal)
  const exercises = page === 'Exercises'
  const all = collection
    ? songs.filter((s) => collection.ids.includes(s.id))
    : page === 'Favorites'
      ? songs.filter((s) => data.favorites.includes(s.id))
      : exercises
        ? catalog.filter((piece) => piece.goal)
        : tab === 'Recently played'
          ? recent
          : tab === 'Imported'
            ? imports
            : librarySongs
  const list = all.filter(
    (s) =>
      filters.every((k) => !filter[k] || filter[k] === s[k]) &&
      [s.title, s.composer, s.skill, s.key, s.genre, s.level]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  )
  const hero = recent[0] ?? catalog[0]
  const modalClose = () => {
    select(undefined)
    open('')
  }
  const grouped = new Map<string, PracticeResult[]>()
  for (const h of data.history) {
    if (!grouped.has(h.id)) grouped.set(h.id, [])
    grouped.get(h.id)!.push(h)
  }
  const tracks = (id: string) => grouped.get(id) ?? []
  const played = (id: string) => tracks(id).reduce((a, h) => a + h.seconds, 0)
  const best = (id: string) => {
    const rows = tracks(id).filter(
      (h) => h.complete && h.mode !== 'Listen' && pitchScore(h) !== null,
    )
    if (!rows.length) return null
    const similar = rows.filter((r) => condition(r) === condition(rows[0]))
    const values = similar.map((r) => pitchScore(r)!)
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length
    const spread = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length)
    return {
      points: Math.max(...values),
      latest: values[0],
      mean: Math.round(mean),
      spread: Math.round(spread),
      values: values.slice(0, 12).reverse(),
      info:
        rows[0].mode +
        ' · ' +
        rows[0].hand +
        ' · ' +
        rows[0].speed +
        '% · ' +
        time(rows[0].start) +
        '–' +
        time(rows[0].end),
    }
  }
  const stats = menu && best(menu.id)
  const collectionForm = (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const name = String(new FormData(e.currentTarget).get('name')).trim()
        if (!name || data.collections.some((c) => c.name === name)) return
        update({ collections: [...data.collections, { name, ids: menu ? [menu.id] : [] }] })
        modalClose()
      }}
    >
      <input
        required
        name="name"
        maxLength={40}
        placeholder="Collection name"
        aria-label="Collection name"
      />
      <button className="primary">Create</button>
    </form>
  )
  if (!loaded) return <div className="empty">{notice || 'Opening library…'}</div>
  if (smart)
    return (
      <SmartImport
        key={smart.id}
        piece={smart}
        mapping={data.resume[smart.id]?.mapping ?? ''}
        close={(saved) => {
          setSmart(undefined)
          say(saved ? 'Guidance saved · ' + smart.title : '')
        }}
      />
    )
  if (active)
    return (
      <Practice
        piece={active}
        origin={origin}
        backLabel={study ? 'Lesson' : page === 'Guided Learning' ? 'Course' : 'Library'}
        openLesson={(l) => {
          setActive(undefined)
          showLesson(l)
        }}
        data={data}
        update={update}
        configure={configure}
        leave={() => {
          setActive(undefined)
          if (page !== 'Guided Learning') navigate(page)
        }}
      />
    )
  return (
    <div
      className="shell"
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        void files(Array.from(e.dataTransfer.files))
      }}
    >
      <div className="dragbar" />
      <aside>
        <div className="brand">
          <span>
            <Piano size={25} />
          </span>
          The Piano Uncle
        </div>
        {views.map((v, i) => {
          const Icon = nav[i]
          return (
            <button
              className={'nav ' + (page === v ? 'active' : '')}
              key={v}
              onClick={() => navigate(v)}
            >
              <Icon />
              {v}
            </button>
          )
        })}
        <div className="divider" />
        <div className="caption flex items-center justify-between">
          Collections
          <button title="New collection" onClick={() => open('New collection')}>
            <Plus size={17} />
          </button>
        </div>
        <button
          className={'nav ' + (page === 'Favorites' ? 'active' : '')}
          onClick={() => navigate('Favorites')}
        >
          <Heart />
          Favorites
        </button>
        <div className="grow overflow-auto">
          {data.collections.map((c) => (
            <button
              className={'nav ' + (collection === c ? 'active' : '')}
              key={c.name}
              onClick={() => navigate('@' + c.name)}
            >
              <Folder />
              <span className="truncate">{c.name}</span>
            </button>
          ))}
        </div>
        <button className="device" onClick={() => navigate('Settings')}>
          <span>
            <KeyboardMusic />
          </span>
          <div>
            <strong>{instrument.input?.name || 'MIDI keyboard'}</strong>
            <small>
              <i className={instrument.input ? 'on' : ''} />
              {instrument.input ? 'Connected' : 'Not connected'}
            </small>
          </div>
          <ChevronRight size={15} />
        </button>
      </aside>
      <main>
        <div className="page">
          <header>
            <h1>{collection?.name ?? (page === 'Library' ? 'Music Library' : page)}</h1>
            {!['Settings', 'Progress', 'Guided Learning'].includes(page) && (
              <>
                <label className="search">
                  <Search />
                  <input
                    placeholder={exercises ? 'Search exercises' : 'Search library'}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {!exercises && (
                  <div className="importActions">
                    <button className="primary" onClick={() => chooseImport(false)}>
                      <Upload /> Import MIDI
                    </button>
                    <details
                      ref={importOptions}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') e.currentTarget.open = false
                      }}
                    >
                      <summary aria-label="Import options" title="Import options">
                        <ChevronDown />
                      </summary>
                      <button className="light" onClick={() => chooseImport(true)}>
                        <Sparkles /> Smart Import
                      </button>
                    </details>
                  </div>
                )}
              </>
            )}
          </header>
          <input
            type="file"
            ref={picker}
            className="hidden"
            multiple
            accept=".mid,.midi"
            onChange={(e) => {
              void files(Array.from(e.target.files || []), smartPicker.current)
              smartPicker.current = false
              e.target.value = ''
            }}
          />
          {page === 'Settings' ? (
            <Settings {...{ settings, configure, say, open }} />
          ) : page === 'Guided Learning' ? (
            <Learning
              data={data}
              pieces={playable}
              current={study}
              select={showLesson}
              update={update}
              launch={(piece, o) => launch(piece, false, o)}
            />
          ) : page === 'Progress' ? (
            <HistoryPanel
              history={data.history}
              songs={playable}
              launch={(piece) => {
                const lesson = lessons.find((l) => l.exercise.id === piece.id)
                if (lesson) showLesson(lesson)
                else void launch(piece)
              }}
            />
          ) : (
            <>
              {page === 'Library' && !query && !show && tab === 'All pieces' && (
                <section className="feature">
                  <Landscape wide seed={hero.art} />
                  <div className="relative">
                    <div className="caption flex gap-2 items-center">
                      {recent.length ? <History /> : <Music />}
                      {recent.length ? 'Continue practicing' : 'Featured piece'}
                    </div>
                    <h2>{hero.title}</h2>
                    <p>{hero.composer}</p>
                    <div className="flex gap-3 mt-5">
                      <button className="primary" onClick={() => launch(hero)}>
                        <Play fill="currentColor" />
                        {data.resume[hero.id]?.t ? 'Resume' : 'Start practice'}
                      </button>
                      <button className="light" onClick={() => launch(hero, true)}>
                        {playing === hero.id ? <Pause /> : <Headphones />}
                        {playing === hero.id ? 'Stop' : 'Preview'}
                      </button>
                    </div>
                  </div>
                </section>
              )}
              <div className="tabs">
                {page === 'Library' ? (
                  ['All pieces', 'Recently played', 'Imported'].map((t, i) => (
                    <button
                      key={t}
                      className={tab === t ? 'selected' : ''}
                      onClick={() => {
                        setTab(t)
                        choose(empty)
                      }}
                    >
                      {t}
                      {i === 0 && <b>{librarySongs.length}</b>}
                    </button>
                  ))
                ) : (
                  <strong>
                    {list.length} {exercises ? 'exercises' : 'pieces'}
                  </strong>
                )}
                <button
                  className={'light ml-auto ' + (show ? 'marked' : '')}
                  onClick={() => expand(!show)}
                >
                  <SlidersHorizontal />
                  Filters{Object.values(filter).filter(Boolean).length || ''}
                </button>
              </div>
              {show && (
                <div className="filters">
                  {filters.map((k, i) => (
                    <select
                      key={k}
                      aria-label={k}
                      value={filter[k]}
                      onChange={(e) => choose({ ...filter, [k]: e.target.value })}
                    >
                      <option value="">
                        {['Composer', 'Difficulty', 'Genre', 'Key', 'Skill'][i]}
                      </option>
                      {Array.from(new Set(all.map((s) => s[k]))).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  ))}
                  <button onClick={() => choose(empty)}>Reset</button>
                </div>
              )}
              <div className="row labels">
                <div>{exercises ? 'Exercise' : 'Piece'}</div>
                <div>Difficulty</div>
                <div>Key</div>
                <div>Duration</div>
                <div>Best</div>
              </div>
              {list.map((s) => {
                const fav = data.favorites.includes(s.id),
                  score = best(s.id),
                  l = levels.indexOf(s.level)
                return (
                  <div key={s.id} className="row item" onClick={() => launch(s)}>
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        className={'thumb ' + (playing === s.id ? 'sounding' : '')}
                        title={'Preview ' + s.title}
                        onClick={(e) => {
                          e.stopPropagation()
                          void launch(s, true)
                        }}
                      >
                        <Landscape seed={s.art} />
                        {playing === s.id ? <Pause /> : <Play fill="white" />}
                      </button>
                      <button className="title">
                        <strong>{s.title}</strong>
                        <small>{s.goal ? s.skill : s.composer}</small>
                      </button>
                    </div>
                    <div className="difficulty">
                      <span>
                        {levels.map((v, i) => (
                          <i className={i <= l ? 'lit' : ''} key={i} />
                        ))}
                      </span>
                      {s.level}
                    </div>
                    <div>{s.key}</div>
                    <div className="nums">{time(s.length)}</div>
                    <div title={score?.info}>
                      {score ? rate(score.points) : '—'}
                      {played(s.id) > 0 && <small>{time(played(s.id))} played</small>}
                    </div>
                    <div className="flex items-center justify-end gap-3">
                      <button
                        aria-label={'Favorite ' + s.title}
                        className={fav ? 'liked' : ''}
                        onClick={(e) => {
                          e.stopPropagation()
                          update({ favorites: toggle(data.favorites, s.id) })
                        }}
                      >
                        <Heart fill={fav ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        title={'Options for ' + s.title}
                        onClick={(e) => {
                          e.stopPropagation()
                          select(s)
                        }}
                      >
                        <Ellipsis />
                      </button>
                    </div>
                  </div>
                )
              })}
              {!list.length && (
                <div className="empty">
                  <FileMusic size={35} />
                  {query || Object.values(filter).some(Boolean)
                    ? 'No matches. Try a different search or filter.'
                    : collection
                      ? 'Use the ••• menu on a piece to add it here.'
                      : page === 'Favorites'
                        ? 'Click a heart to save a favorite.'
                        : tab === 'Imported'
                          ? 'Drop MIDI files here or choose Import MIDI.'
                          : 'Open a piece to start practicing.'}
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {menu && (
        <Modal title={menu.title} close={modalClose}>
          <p>
            {menu.composer} · {menu.bpm} BPM · {menu.key}
          </p>
          <p>
            {menu.source} {editionLabel(menu) && ' · ' + editionLabel(menu)}
          </p>
          {stats && (
            <>
              <h3>Pitch accuracy</h3>
              <p>{stats.info}</p>
              <div className="chart">
                {stats.values.map((n, i) => (
                  <div key={i}>
                    {n}%<i style={{ height: 4 + n * 0.6, width: 18 }} />
                  </div>
                ))}
              </div>
              <p>
                Best {stats.points}% · Latest {stats.latest}% · Average {stats.mean}%
                {stats.values.length > 1 ? ' · Standard deviation ' + stats.spread + ' points' : ''}
              </p>
            </>
          )}
          <h3>Collections</h3>
          {data.collections.map((c) => (
            <button
              className="nav"
              key={c.name}
              onClick={() =>
                update({
                  collections: data.collections.map((item) =>
                    item === c ? { ...c, ids: toggle(c.ids, menu.id) } : item,
                  ),
                })
              }
            >
              <Folder />
              {c.name}
              {c.ids.includes(menu.id) && <Check />}
            </button>
          ))}
          {collectionForm}
          {menu.id.startsWith('m-') && (
            <div className="flex gap-3 mt-5 items-center justify-between">
              <button className="light" onClick={() => reviewImport(menu)}>
                <Sparkles /> Smart Import
              </button>
              <button className="danger" onClick={() => open('Remove imported piece?')}>
                Remove import
              </button>
            </div>
          )}
        </Modal>
      )}
      {modal && (
        <Modal title={modal} close={modalClose}>
          {modal === 'New collection' ? (
            collectionForm
          ) : modal === 'Remove imported piece?' && menu ? (
            <>
              <p>
                This removes the local copy of {menu.title} and all its saved guidance. Your
                original file is untouched.
              </p>
              <button
                className="primary"
                onClick={async () => {
                  stop()
                  await window.piano.remove(menu.id)
                  setImports(imports.filter((s) => s.id !== menu.id))
                  modalClose()
                }}
              >
                Remove copy
              </button>
            </>
          ) : (
            <Credits />
          )}
        </Modal>
      )}
      {notice && <div className="notice">{notice}</div>}
      {drag && <div className="drop">Drop MIDI files to import</div>}
    </div>
  )
}
function Settings({
  settings: s,
  configure: set,
  say,
  open,
}: {
  settings: Library['settings']
  configure: (patch: Partial<Library['settings']>) => void
  say: (s: string) => void
  open: (s: string) => void
}) {
  const adj = s.wireless ? 'bluetooth' : 'usb'
  const playback = s.midiPlayback[s.output] ?? defaultPlayback
  function setPlayback(patch: Partial<MidiPlayback>) {
    set({ midiPlayback: { ...s.midiPlayback, [s.output]: { ...playback, ...patch } } })
  }
  return (
    <div className="settings">
      <section>
        <div className="flex items-center justify-between">
          <h2>Instrument</h2>
          <button className="light" onClick={() => void instrument.connect(s, false)}>
            Rescan MIDI
          </button>
        </div>
        <p>
          Connect a USB MIDI cable or pair WU-BT10 MIDI in Audio MIDI Setup → MIDI Studio →
          Bluetooth. Select the MIDI port here.
        </p>
        <label>
          Input
          <select value={s.input} onChange={(e) => set({ input: e.target.value })}>
            <option value="auto">Automatic</option>
            <option value="">On-screen only</option>
            {instrument.devices().map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Playback
          <select value={s.output} onChange={(e) => set({ output: e.target.value })}>
            <option value="">Mac · Kawai Grand</option>
            {instrument.devices(true).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        {s.output && (
          <>
            <label>
              Playback tone
              <select
                value={playback.program ?? ''}
                onChange={(e) =>
                  setPlayback({ program: e.target.value === '' ? null : +e.target.value })
                }
              >
                <option value="">Keep current MIDI tone</option>
                <optgroup label="Casio PX-S1100">
                  {casioTones.map((name, i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label>
              Playback touch
              <span className="flex items-center gap-3 w-[45%] tabular-nums">
                <input
                  className="flex-1 min-w-0"
                  aria-label="Playback touch"
                  aria-valuetext={playback.velocity + '%'}
                  type="range"
                  min="50"
                  max="120"
                  step="5"
                  value={playback.velocity}
                  onChange={(e) => setPlayback({ velocity: +e.target.value })}
                />
                <span className="w-10 text-right">{playback.velocity}%</span>
              </span>
            </label>
            <p>
              Try Grand Piano Concert to match the PX-S1100 keyboard. Lower the touch for a softer
              attack. These settings affect playback only. Tone names may differ on other devices.
            </p>
          </>
        )}
        <label>
          Key test
          <strong>
            {[...instrument.held.keys()].map(label).join(' ') || 'Play a note'}{' '}
            {instrument.pedal ? '· Sustain' : ''}
          </strong>
          <button
            className="light"
            onClick={async () => {
              if (instrument.voices.some((voice) => voice.until > instrument.now))
                instrument.clear()
              await instrument.warm()
              instrument.play(60, 0.8, instrument.now, 1)
            }}
          >
            Test sound
          </button>
        </label>
        <p role="status">
          {instrument.status ||
            instrument.input?.name ||
            (s.input ? 'No MIDI input connected' : 'On-screen only')}
          {s.output && !instrument.output ? ' · Output unavailable, using Mac audio' : ''}
        </p>
        <label>
          MIDI shortcuts
          <select
            value={s.midiShortcuts ? 'on' : 'off'}
            onChange={(e) => set({ midiShortcuts: e.target.value === 'on' })}
          >
            <option value="off">Off</option>
            <option value="on">Lowest four keys</option>
          </select>
        </label>
        <p>
          A0 plays or pauses, A♯0 restarts, B0 moves back a bar and C1 moves forward. Shortcuts turn
          off when the score uses any of these keys.
        </p>
      </section>
      <section>
        <h2>Timing</h2>
        <label>
          Latency profile
          <select value={adj} onChange={(e) => set({ wireless: e.target.value === 'bluetooth' })}>
            <option value="usb">USB</option>
            <option value="bluetooth">Bluetooth</option>
          </select>
        </label>
        <label>
          Input compensation
          <input
            type="range"
            min="-200"
            max="300"
            value={s[adj]}
            onChange={(e) => set({ [adj]: +e.target.value })}
          />
          {s[adj]} ms
        </label>
        <p>Increase compensation if the device consistently registers notes late.</p>
        <label>
          Match window
          <input
            type="range"
            min="70"
            max="300"
            value={s.window}
            onChange={(e) =>
              set({ window: +e.target.value, tight: Math.min(s.tight, +e.target.value) })
            }
          />
          ±{s.window} ms
        </label>
        <label>
          On time
          <input
            type="range"
            min="10"
            max={s.window}
            value={s.tight}
            onChange={(e) => set({ tight: +e.target.value })}
          />
          ±{s.tight} ms
        </label>
      </section>
      <AISettings />
      <section>
        <h2>Local library</h2>
        <p>
          Backups include imports, guidance, lesson progress, practice history, collections and
          practice settings. AI credentials stay on this Mac.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            className="primary"
            onClick={() =>
              window.piano
                .backup()
                .then((ok) => ok && say('Backup saved'))
                .catch(() => say('Could not save backup'))
            }
          >
            <ArrowDownToLine />
            Back up
          </button>
          <button
            className="light"
            onClick={() =>
              window.piano
                .restore()
                .then((ok) => {
                  if (ok) location.reload()
                })
                .catch(() => say('Could not restore backup'))
            }
          >
            <RotateCcw />
            Restore
          </button>
          <button className="light" onClick={() => open('Credits & licenses')}>
            Credits & licenses
          </button>
        </div>
      </section>
    </div>
  )
}
function HistoryPanel({
  history,
  songs,
  launch,
}: {
  history: PracticeResult[]
  songs: Piece[]
  launch: (p: Piece) => void
}) {
  const summary = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 6 + i)
    return {
      day: d.toLocaleDateString('en', { weekday: 'short' }),
      sec: history
        .filter((h) => new Date(h.date).toDateString() === d.toDateString())
        .reduce((a, h) => a + h.seconds, 0),
    }
  })
  const max = Math.max(1, ...summary.map((x) => x.sec))
  return (
    <div className="settings">
      <section>
        <h2>This week</h2>
        <p>
          {time(summary.reduce((a, x) => a + x.sec, 0))} played · {history.length} total sessions
        </p>
        <div className="chart">
          {summary.map((x) => (
            <div key={x.day}>
              {time(x.sec)}
              <i style={{ height: 4 + (x.sec / max) * 80 }} />
              {x.day}
            </div>
          ))}
        </div>
      </section>
      <h2 className="my-5">Practice history</h2>
      {!history.length && <p>Finish a practice session to see your results here.</p>}
      {history.map((h, i) => {
        const song = songs.find((s) => s.id === h.id)
        return (
          <button className="session" key={i} disabled={!song} onClick={() => song && launch(song)}>
            <div className="grow">
              <strong>{song?.title || 'Removed piece'}</strong>
              <small>
                {new Date(h.date).toLocaleString()} · {time(h.seconds)} ·{' '}
                {h.complete ? 'Complete' : 'Partial'}
              </small>
            </div>
            <div>
              {h.mode} · {h.speed}%
              <small>
                {h.hand} · {time(h.start)} – {time(h.end)}
              </small>
            </div>
            <div>
              {rate(pitchScore(h))} pitch<small>{rate(timingScore(h))} timing</small>
            </div>
            <ChevronRight />
          </button>
        )
      })}
    </div>
  )
}
function Credits() {
  const [licenses, setLicenses] = useState('')
  useEffect(() => {
    void fetch('./notices.txt')
      .then((r) => r.text())
      .then(setLicenses)
  }, [])
  return (
    <>
      <p>
        Piano scores from the Mutopia Project and Noctave, with practice arrangements and original
        exercises by The Piano Uncle. Edition details appear below.
      </p>
      <p>
        Original code, lesson studies, exercises and arrangement contributions by The Piano Uncle ·
        MIT License. Third-party scores, samples and software retain their own terms.
      </p>
      <p>
        Acoustic piano · Versilian Community Sample Library, Kawai Grand, CC0 1.0. Converted to AAC.
        github.com/sgossner/VCSL
      </p>
      <p>
        Inter and DM Serif Display · SIL Open Font License. Electron, React, VexFlow, Tailwind CSS,
        @tonejs/midi and better-sqlite3 · MIT. Icons by Lucide · ISC.
      </p>
      <details>
        <summary>Software & font license texts</summary>
        <pre className="text-xs whitespace-pre-wrap select-text">{licenses}</pre>
      </details>
      {Object.entries(manifest).map(([id, s]) => (
        <p key={id}>
          <strong>{s.attribution}</strong>
          <br />
          {s.source} · {s.edition}
          <small>{s.license}</small>
        </p>
      ))}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
