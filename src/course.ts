import { z } from 'zod'
import { arrange, catalog } from './catalog'
import { describeBar } from './analysis'
import { assign } from './engine'
import { concept, concepts, lessonId, paths, stages, type Concept, type LessonId } from './concepts'
import type { Library, Piece, PracticeResult, Score } from './model'

const definition = z.object({
  id: lessonId,
  topic: concept,
  stage: z.number().int().min(0).max(3),
  title: z.string().min(1),
  text: z.string().min(1),
  example: z.string().min(1),
  question: z.string().min(1),
  choices: z.tuple([z.string(), z.string(), z.string()]),
  answer: z.number().int().min(0).max(2),
  explanation: z.string().min(1),
  task: z.string().min(1),
  right: z.string().min(1),
  left: z.string(),
  key: z.string(),
})
type Drill = Piece & { score: Score }
export type Lesson = z.infer<typeof definition> & { demo: Score; exercise: Drill; related: Piece[] }

const matches: Record<Concept, [string[], string[]]> = {
  Intervals: [
    ['Five fingers on C', 'Skip a key', 'Octave arches', 'Broken thirds'],
    ['Ode to Joy', 'Ode to Joy', 'La Candeur, Op. 100 No. 1', 'Gymnopédie No. 1'],
  ],
  Rhythm: [
    ['Steady pulse', 'Two against one', 'Long and short', 'Changing tides'],
    ['Brahms’ Lullaby', 'Minuet in G', 'Tendre Fleur, Op. 100 No. 10', 'Minuet in G Minor'],
  ],
  Scales: [
    ['Mirror motion', 'C major scale', 'G major scale', 'D minor harmonic scale'],
    ['Ode to Joy', 'Morning Mood', 'Minuet in G', 'Für Elise'],
  ],
  'Chord construction': [
    ['Broken thirds', 'Major triads', 'Minor colors', 'Close harmony'],
    ['Minuet in G Minor', 'La Candeur, Op. 100 No. 1', 'Gymnopédie No. 1', 'Gymnopédie No. 1'],
  ],
  Inversions: [
    ['Major triads', 'Turn the triad', 'Turn the triad', 'Close harmony'],
    ['Prelude in C Major', 'Brahms’ Lullaby', 'Minuet in G', 'Gymnopédie No. 1'],
  ],
  Harmony: [
    ['Steady pulse', 'Rolling bass', 'Major triads', 'Close harmony'],
    ['Ode to Joy', 'Ode to Joy', 'Prelude in C Major', 'Prelude in C Major'],
  ],
  'Sight-reading': [
    ['Five fingers on C', 'Mirror motion', 'Skip a key', 'Changing tides'],
    ['Brahms’ Lullaby', 'Minuet in G', 'La Candeur, Op. 100 No. 1', 'Minuet in G'],
  ],
  'Ear training': [
    ['Quiet fourth finger', 'Skip a key', 'Minor colors', 'Two against one'],
    ['Ode to Joy', 'La Candeur, Op. 100 No. 1', 'Consolation, Op. 100 No. 13', 'Morning Mood'],
  ],
}

function study(
  id: LessonId,
  title: string,
  text: string,
  example: string,
  question: string,
  choices: [string, string, string],
  answer: number,
  explanation: string,
  task: string,
  right: string,
  left = '',
  key = 'C major',
): Lesson {
  const topic = concepts.find((t) => paths[t].some((v) => v === id))!
  const stage = paths[topic].findIndex((v) => v === id)
  const content = definition.parse({
    id,
    topic,
    stage,
    title,
    text,
    example,
    question,
    choices,
    answer,
    explanation,
    task,
    right,
    left,
    key,
  })
  const bpm = [64, 72, 76, 80][stage]
  const score = arrange(right, left, bpm, 4)
  const exercise: Drill = {
    id: 'lesson-' + id,
    title,
    level: stages[stage],
    key,
    score,
    bpm,
    length: score.bars.at(-1)!.end,
    composer: 'The Piano Uncle',
    art: lessonId.options.indexOf(id),
    genre: 'Guided Learning',
    source: 'Original lesson exercise',
    skill: topic,
    goal: task,
  }
  const [upper, lower = ''] = example.split('/')
  const related = matches[topic].map((titles) => catalog.find((s) => s.title === titles[stage])!)
  return { ...content, demo: arrange(upper, lower, 80, 4), exercise, related }
}

export const lessons = [
  study(
    'keys',
    'Keyboard and middle C',
    'Find a pair of black keys near the center. The white key just to their left is middle C, or C4. Moving right raises the pitch. Rest your right thumb on C, index on D and middle finger on E.',
    'C D E D|C:2',
    'Which key is just to the left of each pair of black keys?',
    ['D', 'C', 'F'],
    1,
    'C begins the group C, D, E around two black keys. F sits just before a group of three.',
    'Start on middle C with your right thumb.',
    'C D E D|C:2 D C',
  ),
  study(
    'steps',
    'Steps and skips',
    'An interval measures the distance between notes. In C major a step goes to the next white key. A skip over one white key forms a third. Count both the first and last letters.',
    'C D C E|D F E:2',
    'What interval goes from D up to F?',
    ['A third', 'A second', 'A fourth'],
    0,
    'D, E, F gives three letters. The skip passes over E.',
    'Keep five fingers over C through G and feel each skip.',
    'C E D F|E G F D|C D E C',
  ),
  study(
    'jumps',
    'Fourths, fifths and octaves',
    'Count the letter names from C up to F for a fourth, to G for a fifth and to the next C for an octave. Look at your landing key before moving. Release the first key if the reach feels wide.',
    'C F C G|C C5 G:2',
    'Starting on D, which higher note is a fifth away?',
    ['G', 'B', 'A'],
    2,
    'Count D, E, F, G, A. The fifth spans five letters.',
    'Move the whole hand between the two Cs.',
    'C F G C|D A G D|C C5 G C',
  ),
  study(
    'quality',
    'Interval qualities',
    'Letter names give an interval its number. Half steps give it a quality. A major third spans four half steps. Lower its top note one half step and you hear a minor third.',
    'D F# D F|D+F#:2 D+F:2',
    'Which pair forms a minor third?',
    ['C and E', 'E and G', 'F and A'],
    1,
    'E to F is one half step and F to G adds two. The other pairs span four half steps.',
    'Compare the two thirds from D, then play them together as pairs.',
    'D F# D F|D+F#:2 D+F:2|E G E G#|E+G:2 E+G#:2',
  ),

  study(
    'pulse',
    'Pulse and rests',
    'Count one, two, three, four evenly. In 4/4 each quarter note lasts one beat. A quarter rest takes the same time in silence. Keep counting as the sound stops.',
    'C C - C|C:2 C:2',
    'How many beats does a quarter rest take in 4/4?',
    ['Zero', 'Two', 'One'],
    2,
    'A rest reserves its full beat. After two notes and one rest, the next note lands on four.',
    'Count aloud through the silent beats.',
    'C C - C|D - D -|E E D C',
  ),
  study(
    'subdivision',
    'Subdivision',
    'Divide each quarter-note beat into two equal eighth notes. Say “one and two and” while tapping only the numbers. The extra syllables place the faster notes between taps.',
    'C:0.5 D:0.5 E C:0.5 D:0.5 E',
    'How many even eighth notes fill a bar of 4/4?',
    ['Eight', 'Four', 'Six'],
    0,
    'Four beats with two eighth notes each make eight attacks.',
    'Count the pairs evenly over the slower left hand.',
    'C:0.5 D:0.5 E:0.5 F:0.5 G E|F:0.5 E:0.5 D:0.5 C:0.5 D C',
    'C3 G3 C3 G3',
  ),
  study(
    'dotted',
    'Dotted notes and ties',
    'A dot adds half the written value. A dotted quarter lasts three eighth notes. A tie joins two notes of the same pitch into one held sound, even across a bar line.',
    'C:1.5 D:0.5 E:2|G:1.5 F:0.5 E:2',
    'A quarter tied to an eighth sounds for how many beats in 4/4?',
    ['Half a beat', 'One and a half', 'Two'],
    1,
    'Hold for one beat plus half a beat. Strike the key only once.',
    'Count three eighths on each long note, then one on the short one.',
    'C:1.5 E:0.5 D:1.5 F:0.5|G:1.5 E:0.5 C:2',
  ),
  study(
    'syncopation',
    'Syncopation',
    'Emphasize a normally weak part of the beat. Enter on the “and” after one and hold across beat two. Listen to the bass marking the beats under the displaced melody.',
    '-:0.5 E G E C:0.5/C3 C3 G2 G2',
    'Which entry places an accent between beats?',
    ['Beat one', 'Beat three', 'The “and” of two'],
    2,
    'The “and” divides a beat in half. Holding the note across the next beat strengthens the displacement.',
    'Steady left hand, right hand entering half a beat later.',
    '-:0.5 E G E D:0.5|-:0.5 F A F E:0.5|D:0.5 E:1.5 C:2',
    'C3 C3 G2 G2|F2 F2 C3 C3|G2 G2 C3:2',
  ),

  study(
    'five',
    'Five-finger patterns',
    'Number the fingers of each hand from thumb (1) to little finger (5). Put your right thumb on C and spread fingers 2 through 5 over D, E, F and G. Use small movements to connect the notes.',
    'C D E F|G F E D',
    'Which right-hand finger plays F in this position?',
    ['4', '2', '5'],
    0,
    'C, D, E, F, G line up with fingers 1, 2, 3, 4, 5.',
    'Play evenly with fingers 1 2 3 4, then 5 3 2 1.',
    'C D E F|G E D C',
  ),
  study(
    'crossing',
    'C major and thumb crossing',
    'The C major scale uses eight white keys from C to C. Play C D E with 1 2 3, then bring your thumb under to F. Continue 2 3 4 5. Reverse the motion coming down.',
    'D E F G|F E D C',
    'Where does the right thumb land after E on the way up?',
    ['G', 'F', 'A'],
    1,
    'Using 1 on F leaves four fingers available for G, A, B and the upper C.',
    'Right hand up with 1 2 3 1 2 3 4 5, then reverse.',
    'C D E F|G A B C5|B A G F|E D C:2',
  ),
  study(
    'accidentals',
    'G major and accidentals',
    'A sharp raises a note by one half step. In G major, F becomes F sharp. This puts the last half step just below G, matching the sound of B moving to C in C major.',
    'D E F# G|G F# E D',
    'Which note changes from the white keys in G major?',
    ['C', 'B', 'F'],
    2,
    'F sharp is the black key immediately to the right of F, a half step below G.',
    'Cross the thumb onto C and play F sharp with finger 4.',
    'G3 A3 B3 C|D E F# G|F# E D C|B3 A3 G3:2',
    '',
    'G major',
  ),
  study(
    'minor',
    'Natural and harmonic minor',
    'A natural minor uses the white keys from A to A. Raise the seventh note, G, to G sharp for harmonic minor. Listen to the larger gap after F and the strong pull back to A.',
    'E F G A|E F G# A',
    'Which degree changes in harmonic minor compared with natural minor?',
    ['Seventh', 'Sixth', 'Third'],
    0,
    'The seventh moves up a half step, bringing it closer to the tonic.',
    'Compare both endings with the same pulse.',
    'A3 B3 C D|E F G A|A3 B3 C D|E F G# A',
    '',
    'A minor',
  ),

  study(
    'thirds',
    'Stacking thirds',
    'Play C, skip D to E, then skip F to G. Stacking two thirds builds a three-note chord called a triad. Play the notes one at a time to hear the layers, then play them together.',
    'C E G C+E+G',
    'Which note completes the stack D, F, …?',
    ['G', 'A', 'B'],
    1,
    'F to A skips G, making a second third on top of D to F.',
    'Use fingers 1, 3 and 5 for each shape.',
    'C E G C+E+G|D F A D+F+A',
  ),
  study(
    'major-triads',
    'Major triads',
    'A major triad combines a major third above the root with a minor third above that. From C, count four half steps up to E and three more to G. Move the same spacing to F or G.',
    'C+E+G:2 F+A+C5:2|G+B+D5:2 C+E+G:2',
    'Which notes build a G major triad?',
    ['G B D', 'G B E', 'G A D'],
    0,
    'G to B spans four half steps. B to D adds three.',
    'Play each major shape broken, then together.',
    'F A C5 F+A+C5|G B D5 G+B+D5|C E G C+E+G',
  ),
  study(
    'minor-triads',
    'Minor triads',
    'Lower the middle note of a root-position major triad by a half step. The root and fifth stay fixed. Try A C sharp E, then A C E and listen to the change in color.',
    'A3+C#+E:2 A3+C+E:2',
    'Which note changes D major to D minor?',
    ['A becomes G', 'D becomes C', 'F sharp becomes F'],
    2,
    'The major third D to F sharp narrows to the minor third D to F.',
    'Keep the outer fingers in place as the middle note moves.',
    'D F# A D+F#+A|D F A D+F+A|A3+C#+E:2 A3+C+E:2',
    '',
    'A minor',
  ),
  study(
    'sevenths',
    'Seventh chords',
    'Add one more third above a triad. The four notes G B D F form a dominant seventh chord in C major. Listen to the tension between B and F, then hear B rise to C and F fall to E.',
    'G3+B3+D+F:2 G3+C+E:2',
    'Which note adds the seventh to G B D in C major?',
    ['E', 'F', 'F sharp'],
    1,
    'Count seven letter names from G to F. C major uses F natural.',
    'Outline G7, then let its tension resolve to C.',
    'G3 B3 D F|G3+B3+D+F:2 G3+C+E:2|B3+F:2 C+E:2',
  ),

  study(
    'root',
    'Root position',
    'The root names a chord. When the root is the lowest sounding note the chord is in root position. Stack C E G, then F A C. Notice which note your right thumb plays.',
    'C+E+G:2 F+A+C5:2',
    'Which order puts a C major triad in root position, low to high?',
    ['C E G', 'E G C', 'G C E'],
    0,
    'C is the root of C major. The lowest note decides the position.',
    'Play the root alone before each complete triad.',
    'C C+E+G:3|F F+A+C5:3|G G+B+D5:3|C C+E+G:3',
  ),
  study(
    'first',
    'First inversion',
    'Move the lowest C of C E G up an octave. The notes become E G C. The chord keeps its name, but the third is now the lowest note. Try right-hand fingers 1 2 5.',
    'C+E+G:2 E+G+C5:2',
    'What is the lowest note of F major in first inversion?',
    ['F', 'C', 'A'],
    2,
    'F A C becomes A C F when the root moves to the top.',
    'Listen for the new bass while keeping E and G in place.',
    'C+E+G:2 E+G+C5:2|E G C5 E+G+C5|C+E+G:4',
  ),
  study(
    'second',
    'Second inversion',
    'Move E in E G C up one octave and G becomes the bass. With the fifth on the bottom the chord is in second inversion. The three notes still spell C major.',
    'E+G+C5:2 G+C5+E5:2',
    'Which order puts G major in second inversion?',
    ['B D G', 'D G B', 'G B D'],
    1,
    'D is the fifth of G major, so D belongs in the bass.',
    'Climb through three positions and come back down.',
    'C+E+G:2 E+G+C5:2|G+C5+E5:2 E+G+C5:2|C+E+G:4',
  ),
  study(
    'leading',
    'Smooth voice leading',
    'Think of each chord tone as a separate voice. Keep shared notes in place and move the others to nearby keys. C E G can reach C F A by moving two fingers up one step each.',
    'C+E+G:2 C+F+A:2|B3+D+G:2 C+E+G:2',
    'Which F major shape keeps C4 in place when leaving C4 E4 G4?',
    ['C4 F4 A4', 'F4 A4 C5', 'A3 C5 F5'],
    0,
    'The first shape keeps C4 and lets E4 and G4 move up by step.',
    'Look for the smallest movements between shapes.',
    'C+E+G:2 C+F+A:2|C+E+G:2 B3+D+G:2|C+E+G:4',
  ),

  study(
    'tonic',
    'Finding the tonic',
    'The tonic is the home note of a key. Sing or play C D E D and pause. Finish on C and hear the sense of arrival. A bass C helps your ear remember home.',
    'C D E D|C:3/C3:4|C3:3',
    'Which note is home in G major?',
    ['C', 'G', 'D'],
    1,
    'The key takes its name from its tonic. In G major, that note is G.',
    'Return to C above a steady bass.',
    'C E D E|G E D C',
    'C3:4',
  ),
  study(
    'dominant',
    'Dominant resolution',
    'The chord built on scale degree five is the dominant, written V. In C major that is G major. Listen to B leading up to C as V returns to the tonic chord I.',
    'B3+D+G:2 C+E+G:2/G2:2 C3:2',
    'Which bass movement supports V to I in C major?',
    ['C to F', 'F to G', 'G to C'],
    2,
    'G is the fifth degree of C major and C is the tonic.',
    'Hear B rise to C as the bass moves from G to C.',
    'G D B3:2|C E G:2|B3+D+G:2 C+E+G:2',
    'G2:4|C3:4|G2:2 C3:2',
  ),
  study(
    'cadence',
    'I–IV–V–I',
    'Roman numerals name chords by the scale degree of their root. Start at I, move away to IV, build tension on V and come home to I. In C these roots are C, F, G and C.',
    'C+E+G:2 C+F+A:2|B3+D+G:2 C+E+G:2/C3:2 F2:2|G2:2 C3:2',
    'Which chord is IV in C major?',
    ['F major', 'G major', 'D minor'],
    0,
    'The fourth scale degree is F. F A C makes its major triad.',
    'Let the bass state each root while the right hand connects the chords.',
    'C+E+G:4|C+F+A:4|B3+D+G:4|C+E+G:4',
    'C3:4|F2:4|G2:4|C3:4',
  ),
  study(
    'two-five-one',
    'ii–V–I progressions',
    'Lowercase ii indicates a minor chord on the second scale degree. In C major, D minor prepares G7, which resolves to C. Listen for the shared F between the first two chords and its fall to E.',
    'D+F+A:2 B3+D+F:2|C+E+G:4/D3:2 G2:2|C3:4',
    'Which three roots form ii–V–I in C major?',
    ['F G C', 'D G C', 'D F G'],
    1,
    'D is degree two, G is five and C is one. The bass supplies the root under each right-hand shape.',
    'Keep D and F as you move to G7, then resolve.',
    'D F A F|D+F+A:2 B3+D+F:2|C+E+G:4',
    'D3:4|D3:2 G2:2|C3:4',
  ),

  study(
    'treble',
    'Treble landmarks',
    'The treble clef curls around the second line from the bottom, G4. Middle C sits on a short line below the staff. Find one of these landmarks first and read nearby notes from it.',
    'C E G E|G F E D',
    'Which note sits on the second line of the treble staff?',
    ['E4', 'C4', 'G4'],
    2,
    'The bottom line is E4, the space above it F4, and the next line G4.',
    'Look from middle C to G and back, reading the spaces between.',
    'C D E G|F E D C',
  ),
  study(
    'bass',
    'Bass landmarks',
    'The two dots of the bass clef surround F3, the fourth line from the bottom. Middle C sits one short line above this staff. Read down from F through E and D to C3.',
    '-:4|-/F3 E3 D3 C3|G3 F3 E3 F3',
    'Which note sits between the two bass clef dots?',
    ['F3', 'G3', 'C3'],
    0,
    'The dots mark F3. E3 is in the space just below the marked line.',
    'Use the left hand and find F3 before starting.',
    '-:4|-:4',
    'F3 E3 D3 C3|D3 F3 G3 F3',
  ),
  study(
    'reading',
    'Reading by interval',
    'Read the shape of a line. A step goes from a line to the adjacent space or back. A third moves from line to neighboring line, or space to neighboring space. Notice the direction before naming the note.',
    'E G F A|G E F D',
    'What is the interval from one staff space to the very next space above?',
    ['A second', 'A third', 'A fifth'],
    1,
    'There is one line between the spaces. The two notes are two scale steps apart.',
    'Read one shape ahead and feel the skips.',
    'D F E G|A F G E|F D E C',
  ),
  study(
    'coordination',
    'Grand staff coordination',
    'Read vertically for notes that sound together. Scan the bass change first, then look ahead along the upper staff. A held bass can support several shorter melody notes.',
    'E F G E|D G C:2/C3:2 E3:2|G2:2 C3:2',
    'What does vertical alignment on the grand staff usually tell you?',
    ['Equal pitch', 'Equal duration', 'A shared start time'],
    2,
    'Notes starting on the same beat line up even if one hand sustains longer.',
    'Look ahead to the next bass change as you read the melody.',
    'E G F E|D:2 E F|G E D:2|C:4',
    'C3:2 A2:2|B2:2 D3:2|E3:2 G2:2|C3:4',
  ),

  study(
    'direction',
    'Pitch direction',
    'Listen to two notes. Hum the first, then slide your voice to the second. Notice whether you travel up, travel down or stay in place. Replay the example as often as you like.',
    'G:2 D:2',
    'Which way does the second note move?',
    ['Down', 'Up', 'It stays level'],
    0,
    'The second note, D, is lower than the first G. On a piano it lies to the left.',
    'Play both directions and sing the last note of each pair.',
    'C:2 E:2|G:2 D:2|E:2 C:2',
  ),
  study(
    'distances',
    'Recognizing intervals',
    'Compare the gap between two notes with the opening leap of Twinkle, Twinkle, Little Star. That leap spans a perfect fifth. An octave lands on the same note name in a new register.',
    'D:2 A:2',
    'What distance do you hear?',
    ['An octave', 'A step', 'A perfect fifth'],
    2,
    'D up to A spans five letters and seven half steps, the same leap as C to G.',
    'Compare a step, a fifth and an octave.',
    'C:2 D:2|C:2 G:2|C:2 C5:2',
  ),
  study(
    'colors',
    'Major and minor sounds',
    'Listen twice to the chord pair. Follow the middle voice while the outer notes stay fixed. A downward half step in that voice changes a root-position major triad to minor.',
    'D+F#+A:2 D+F+A:2',
    'Which chord is minor?',
    ['The first', 'The second', 'Both'],
    1,
    'F sharp falls to F while D and A stay in place. D major becomes D minor.',
    'Alternate the two colors and listen to the middle note.',
    'A3+C#+E:2 A3+C+E:2|D+F+A:2 D+F#+A:2',
  ),
  study(
    'echo',
    'Repeating short melodies',
    'Listen to the whole phrase, then sing it back in two small groups. Notice repeated notes and the turning point. Use the rhythm to keep your place when you play the echo.',
    'C E G G|F D C:2',
    'Which note repeats at the top of this phrase?',
    ['G', 'E', 'F'],
    0,
    'The phrase climbs C E G, repeats G and descends F D C. Sing it once more before playing.',
    'Echo the phrase and finish with a small variation.',
    'C E G G|F D C:2|C E G G|F E D C',
  ),
].sort((a, b) => a.stage - b.stage || concepts.indexOf(a.topic) - concepts.indexOf(b.topic))

export const lessonById = (id: LessonId) => lessons.find((l) => l.id === id)!
export const completed = (data: Library, id: LessonId) =>
  !!(data.lessons[id]?.checked && data.lessons[id]?.played)
export const nextLesson = (data: Library) =>
  data.lastLesson && !completed(data, data.lastLesson)
    ? lessonById(data.lastLesson)
    : lessons.find((l) => !completed(data, l.id))

export function earnsCredit(lesson: Lesson, result: PracticeResult) {
  return (
    result.id === lesson.exercise.id &&
    result.mode === 'Learn' &&
    result.complete &&
    result.start === 0 &&
    result.end === lesson.exercise.length &&
    result.expected === lesson.exercise.score.notes.length &&
    result.correct === result.expected
  )
}

export function suggestedPractice(history: PracticeResult[], pieces: Piece[]) {
  for (const result of history) {
    if (!result.weak.length || result.mode === 'Listen') continue
    const piece = pieces.find((p) => p.id === result.id)
    if (!piece) continue
    // Imported scores are loaded on demand. New results record the first playable
    // passage at practice time. Older imports have no verified passage yet.
    if (!piece.score && !result.focus) continue
    const score = piece.score && assign(piece.score, result.mapping)
    const bar = result.weak.find(
      (i) => i >= 0 && Number.isInteger(i) && (!score || describeBar(score, i, result.hand)),
    )
    if (bar === undefined) continue
    const focus =
      (bar === result.weak[0] ? result.focus : undefined) ??
      lessons.find((l) => l.exercise.id === piece.id)?.id ??
      (score ? describeBar(score, bar, result.hand)?.lesson : undefined)
    const lesson = focus
      ? lessonById(focus)
      : lessons.find((l) => l.related.some((p) => p.id === piece.id))
    if (lesson) return { piece, lesson, bar, hand: result.hand, mapping: result.mapping }
  }
}
