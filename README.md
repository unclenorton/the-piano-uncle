# The Piano Uncle

<img width="1402" height="962" alt="Screenshot 2026-12-18 at 1 51 24 AM" src="https://github.com/user-attachments/assets/2814be2c-adf4-4d44-9ffd-69924d01b6fa" />

An offline practice app for macOS built with Electron, React, Bun and TypeScript 7.
The [implementation plan](PLAN.md) describes the product and its offline practice engine.

## License

The project's original code, documentation, exercises, lesson studies and
contributions to arrangements are available under the [MIT License](LICENSE). Third-party
scores, samples, fonts and software have their own terms; see the content notes
below, [score sources](src/scores/README.md) and the in-app credits.

## Guided Learning

<img width="1402" height="962" alt="Screenshot 2026-12-18 at 1 51 27 AM" src="https://github.com/user-attachments/assets/8e3ee4ad-b10a-4448-aa37-0c85a540ac84" />

Choose **Guided Learning** in the sidebar to explore 32 lessons. Follow the
numbered path across four stages, or open any topic. Each lesson includes an
example, a short check, a playing task, an exercise and a piece from the library.
Listen to the audio before answering an ear-training check. Sight-reading tasks
start in sheet music view with note names hidden.

Pass the check and finish the full playing task in **Learn** at any speed.
Retries are fine. Both milestones are saved separately, so you can return later.
The dashboard suggests lessons and measure loops from difficult passages in
practice history. Lesson tasks work with the on-screen keyboard and MIDI input.

## Smart Import

Use the arrow beside **Import MIDI** to choose **Smart Import** for one file,
or open **••• → Smart Import** on a previously imported piece. The app keeps a
normal library copy even if you discard the suggestions. Ordinary imports and
drag-and-drop skip this analysis.

1. Review the suggested finger numbers (1 is the thumb, 5 the little finger),
   audition a measure and edit its practice note. Use the blank option to
   remove a fingering. A blank suggestion can indicate an ambiguous hand or an
   unplayable stretch.
2. Choose **Save guidance**. Manual changes, including cleared numbers, take
   priority over subsequent analysis. Reset a field to use its suggestion again.
3. Toggle **Fingering** and **Tips** in practice. Use the suggested lesson or
   loop the current measure. Guidance is specific to the hand assignment.
   After changing **Tracks**, return to the library and reopen Smart Import to
   analyze the new assignment. Switching back restores the previous guidance.

All suggestions are practice aids. The original MIDI, playback and scoring
stay unchanged. The offline solver uses dynamic programming over held keys and
finger positions, informed by [Al Kasimi, Nichols and Raphael (2007)](https://archives.ismir.net/ismir2007/paper/000355.pdf).

### Optional AI review

In **Settings → AI · Smart Import**, enter the base URL of an OpenAI-compatible
Chat Completions provider (including the version path), model ID and personal API
key. The app appends `/chat/completions`. HTTPS is required except for loopback
servers, where a key is optional. Keys are encrypted locally using Electron
safeStorage. Provider settings and keys are excluded from backups.

**Review with AI** asks for confirmation each time. It sends up to four
passages of at most two measures and 96 playable attacks each. The provider
receives pitches, timing, hands, fingering options and related lesson IDs.
The MIDI file, filename, track names, personal edits and practice history stay
local. Check the provider's data handling and charges before confirming.
Cancel or continue with offline suggestions if the provider is unavailable.
Removing a library import also removes its saved guidance.

## Practice

|Falling keys|Sheet music|
|--|--|
|<img width="1402" height="962" alt="Screenshot 2026-12-18 at 1 53 21 AM" src="https://github.com/user-attachments/assets/395a740a-b7e4-4e0e-b590-dc9ef4a13fea" />|<img width="1402" height="962" alt="Screenshot 2026-12-18 at 1 53 26 AM" src="https://github.com/user-attachments/assets/81598f11-a4c1-44fd-b134-336695880f38" />|

Choose **Start practice** to try Ode to Joy. Play the demo in Listen, switch to
Learn to work through a passage, or select Perform to practice in time. Click
the on-screen keys or connect a MIDI piano. Use the hand selector to hear the
other hand automatically. Switch between the score and falling keys during play.

- **Sheet music** fits up to six measures across the window. Dense passages
  get more space. The last measure stays visible when the page turns.
- In **Learn**, play the indicated note or chord on the MIDI or on-screen piano
  to start or resume immediately. The first strike counts. A piano start skips
  the count-in and any leading rests for your hand. Use **Space** or **Play**
  to hear the lead-in instead.
- **Settings → Instrument → MIDI shortcuts** optionally turns the four lowest
  keys of an 88-key controller into practice controls. A0 plays or pauses,
  A♯0 restarts, B0 goes back one bar and C1 goes forward one bar. Shortcuts
  default to off. If a piece uses any of those pitches, all four keys play
  normally. The piano's own speakers may still sound those notes.
- **Space** plays or pauses. **R** restarts. **←** and **→** move between
  measures. **F** toggles full screen. Arrow shortcuts pause while editing inputs.
- The two numbered selectors set the first and last measures of a loop. Use
  the flag to review a partial session. Finished loops appear in Progress.
- The library accepts drag and drop or **Import MIDI**. Imported songs default
  to a middle C hand split. Use **Tracks** in practice to change it.
- Click the three dots on a row to organize collections or see comparable scores.
  Bests use completed attempts for the same mode, hands, speed, passage,
  hand mapping and scoring thresholds. Learn does not grade timing.
- Use **Settings** to select MIDI ports, compensate for latency, export a
  backup, restore a backup or view credits. A restore replaces local data
  after confirmation. The SQLite database is stored under Electron's userData
  directory and includes copies of imported files.

For a PX-S1100, plug the USB Type-B port into the Mac, or connect **WU-BT10 MIDI**
in Audio MIDI Setup under MIDI Studio → Bluetooth. Check that the key tester
responds. Choose the Mac or the Casio as the playback output. Live hardware
keystrokes are never echoed back. For wireless input, select the Bluetooth
latency profile manually. If a device appears in MIDI Studio but is missing
from the input list, choose **Settings → Rescan MIDI**.
See the [Casio guide](https://www.casio.com/content/dam/casio/global/support/manuals/electronic-musical-instruments/pdf/008-en/p/PXS1100_connectionguide_EN.pdf).

The PX-S1100 uses a separate part for incoming MIDI. In **Settings → Instrument**,
select the Casio under **Playback** and choose **Grand Piano Concert** under
**Playback tone**. Use **Test sound** to compare middle C with the same key
played by hand. Try **Grand Piano Mellow** or reduce **Playback touch** if
the attack sounds too bright. Touch scales the outgoing note velocities.
These choices are stored per MIDI output and leave your live input unchanged.
**Keep current MIDI tone** sends no tone change, so the last selected sound
can remain active on the device. Preset names follow the [PX-S1100 tone list](https://www.casio.com/content/dam/casio/global/support/manuals/electronic-musical-instruments/pdf/008-en/p/PXS1100_usersguide_EN.pdf#page=57).

## Development

Install Bun 1.4.4 and Node.js 24 or 25. Put both on PATH. Native dependencies
may need Xcode command line tools. The first install and package step need
network access. The built application runs offline.

```sh
export PATH="$HOME/.bun/bin:$PATH"
bun install --frozen-lockfile
bun run dev
```

The development command builds the app once, rebuilds better-sqlite3 for
Electron, and launches it. Restart after edits.

```sh
bun run typecheck
bun run test
bun run package
export PACKAGED="$PWD/out/The Piano Uncle-darwin-arm64/The Piano Uncle.app/Contents/MacOS/The Piano Uncle"
bun run test:e2e
```

To require physical USB detection, run the desktop test suite with
`MIDI_DEVICE="CASIO USB-MIDI"` and the Casio as the first connected input.

Forge produces a local application in `out/`. Tests use temporary profiles
and muted output. With PACKAGED unset, the desktop suite uses the local
Electron installation and requires a built app and Electron ABI rebuild.
The Mac CI job targets Apple Silicon. There is no distribution signing,
notarization or Windows release yet.

## Content and limitations

The [catalog](src/catalog.ts) includes 23 pieces and 20 original exercises.
The 32 lesson studies are separate. The 23 [classical piano scores](src/scores/README.md)
use public-domain and CC0 editions. Repeat handling follows each MIDI edition;
some scores have repeats expanded for practice.
Ode to Joy covers the theme and a piano reprise. Library previews play built-in
pieces in full and limit personal imports to 30 seconds. See Settings → Credits
& licenses for sources.

The 15 Kawai sustain samples are from [VCSL](https://github.com/sgossner/VCSL)
under its [CC0 1.0 dedication](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/LICENSE).
[scripts/samples.mjs](scripts/samples.mjs) pins the source
revision and records conversion to AAC. The app also includes software and
font license texts generated from installed packages.

Standard MIDI formats 0 and 1 with musical tick timing are supported. The
importer accepts files up to 16 MiB, four hours and 20,000 measures. Imported
notation is an approximation of the performance. Dense polyphony, tuplets,
enharmonic spellings and overlapping voices can be simplified. All tracks
use piano sound. The original timing is retained for playback and scoring.
Notes outside the 88-key range (A0–C8) play as accompaniment and are excluded
from practice targets.

Hardware acceptance still requires testing USB and Bluetooth on a PX-S1100,
including pedal, disconnect/reconnect, no doubled sound, and timing calibration.
The automated frame sampling test measures animation callbacks. Physical
key-to-screen latency needs a separate measurement.
