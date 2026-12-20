# The Piano Uncle

Build a personal, offline-first piano practice app for macOS. Keep the music
engine portable for a future Windows release. All material is unlocked. No
account, subscription, ads, or network connection is required to practice.

## Toolchain

- Use **Bun 1.4.4** for dependency management and project scripts. Pin it in
  `packageManager`, commit `bun.lock`, use a hoisted dependency layout, and run
  `bun install --frozen-lockfile` in CI. Review required install scripts and
  explicitly trust only the packages that need them.
- Pin **TypeScript 7.0.2** as a development dependency. Enable strict checking
  for main, preload, renderer, workers, shared engine, and tests. Separate Node
  and DOM types. Run the local compiler with `tsc --noEmit` for each environment
  before packaging. Vite handles bundling.
- Use Electron, Electron Forge, Vite, React, and Tailwind CSS. Run the Forge
  CLI under Node through Bun scripts. The desktop app runs on Electron's
  bundled Node and Chromium. End users do not need Bun or a separate Node install.
- Use SQLite via better-sqlite3 in the main process. Rebuild the native module
  for the target Electron ABI and architecture and unpack it from ASAR.
  Verify database writes and reads in a packaged macOS build in phase 1.
- Expose `bun run dev`, `bun run typecheck`, `bun run test` (Vitest),
  `bun run test:e2e` (Playwright), and `bun run package` (Forge). Check a clean
  install, type checking, unit tests, desktop tests, and packaging in CI.

## 1. Prove the music engine and desktop build

Keep the engine independent of React, Electron, hardware, and storage. Share
typed contracts for Song, NoteEvent, TempoMap, PracticeSession, PracticeResult,
MidiDevice, and PlaybackClock. The main process owns files and SQLite. Use a
sandboxed, context-isolated renderer, disable Node integration, expose a narrow
typed preload bridge, and limit MIDI permissions to the local app.

Parse standard MIDI formats 0 and 1 with musical tick timing in a worker using
@tonejs/midi. Preserve performance timing, velocities, durations, tempo and meter
changes, tracks, and sustain events. Explain malformed or unsupported files
without losing the current song. Use a separate derived notation model.

Schedule playback against the Web Audio clock independently of rendering.
Bundle CC0 piano samples from the [Versilian Community Sample Library](https://versilian-studios.com/vcsl/).
Offer sampled audio or Web MIDI output to a connected instrument. Avoid echoing
live input through a piano already producing its own sound. Clear pending events,
pedal state, and sounding voices on pause, seek, loop restart, or disconnect.

Use the Casio Privia PX-S1100 as the reference device. Test USB Type-B and
WU-BT10 Bluetooth MIDI paired through macOS Audio MIDI Setup. Provide device
status, input/output selectors, a live key tester, automatic reconnection, and
separate USB and Bluetooth latency adjustments. Listening, browsing, and the
interactive on-screen keyboard work without hardware.

**Exit check** — Launch the packaged app offline, persist a database entry
across restarts, play a MIDI file, and verify live key highlights and audio
routing on both physical connections. Record hardware checks separately from
simulated MIDI results.

## 2. Practice workspace

Use a charcoal workspace, ivory keys and notation surfaces, blue and amber
hands, and a sidebar for Library, Exercises, Progress, and Settings.

- Draw falling notes with duration-proportional lengths above an interactive
  88-key keyboard using Canvas 2D and requestAnimationFrame. Render only visible notes.
- Use VexFlow for treble and bass staves, a moving playhead, automatic scrolling,
  upcoming measures, and live feedback. Precompute nearby measures. Quantize
  only notation, grouping chords and resolving rests, ties, accidentals, and
  staff assignment. Curate bundled scores. For imports, allow track assignment
  or a configurable pitch split and flag approximate notation when necessary.
- Share transport, optional note labels, progress, and settings between views.
  Include play, pause, restart, seek, 25–150% speed, measure loops, hand selection,
  accompaniment for the other hand, metronome, count-in, full screen, and shortcuts.
- **Listen** plays the entire piece. **Learn** waits for the selected notes,
  accepting chords incrementally and tracking mistakes, retries, and completion
  without timing grades. **Perform** keeps time and scores individual attacks.
- Match each timestamped attack to the nearest unmatched expected note of the
  same pitch within a configurable ±150 ms window, breaking ties in score order.
  Count matches within ±60 ms as on time. Pitch accuracy is matches divided by
  expected notes plus extras. Timing accuracy is on-time matches divided by all
  matches. Show unavailable metrics when denominators are zero. Capture velocity,
  duration, and pedal where available without grading them.

**Exit check** — Learn a chord one note at a time, switch views mid-loop without
losing position, perform the passage, and verify early, late, missed, and extra
notes against synthetic timestamped performances.

## 3. Library, repertoire, and progress

- Import .mid and .midi by picker or drop, copying files into managed storage.
  Support preview, search, collections, favorites, recent pieces, resume,
  and filters for composer, difficulty, genre, key, and skill.
- Persist sessions outside the playback path. Display time, attempts, speed,
  accuracy trends, consistency, and bests under equivalent mode, hand, tempo,
  range, and scoring settings. Highlight difficult measures with actions to
  loop them, try again, or return to the library. Provide local backup and restore.
- Ship 20 original arrangements of familiar public-domain melodies and classics,
  from Twinkle, Twinkle, Little Star and Ode to Joy through Petzold's Minuet in G,
  Für Elise, Bach's C major Prelude, and Gymnopédie No. 1. Label excerpts and
  simplifications. Check composition and edition rights for intended territories.
  Keep contemporary copyrighted hits out of the bundle.
- Ship four original exercises in each of five groups covering finger independence,
  scales, chords and inversions, rhythm and coordination, and arpeggios and hand
  independence. Include goals, tips, suggested tempo, and applicable fingering.
- Tag material by concept for future lessons. Maintain composer, composition,
  source edition, arranger, license, and attribution records for every item.
  Expose music, samples, and software credits in the app.

**Exit check** — Move an original import, relaunch, resume the managed copy,
compare equivalent attempts, restore a backup into an empty profile, and check
all 40 items and their credits offline.

## 4. Release verification

Test repeated notes, chords, tempo changes, sustain, seeking, loop boundaries,
malformed files, disconnects, and long sessions. Benchmark dense files and normal
practice on Mac, targeting 60 FPS and under 20 ms at the 95th percentile from
MIDI receipt to visible feedback. Report measured results separately from
end-to-end hardware latency. Verify the packaged Mac build offline. Defer Windows
distribution until physical Windows tests pass.

## 5. Guided Learning and Smart Import

Offer 32 freely navigable theory lessons paired with exercises in intervals,
rhythm, scales, chord construction, inversions, harmony, sight-reading, and
ear training. Use concept tags and difficult passages to suggest relevant practice.
Track concept checks and completed Learn exercises independently.

Analyze imported MIDI on demand for editable fingering and measure-level tips.
Keep AI review optional with explicit consent for each request. Include guidance
and course progress in local backups and keep credentials separate.
