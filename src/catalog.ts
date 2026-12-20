import type { Piece, Score, NoteEvent, Hand } from './model'
import { decode } from './importer'
import { assign } from './engine'
import joy from './scores/joy.mid?url&inline'
import elise from './scores/elise.mid?url&inline'
import gymnopedie from './scores/gymnopedie.mid?url&inline'
import minuet from './scores/minuet.mid?url&inline'
import prelude from './scores/prelude.mid?url&inline'
import lullaby from './scores/lullaby.mid?url&inline'
import morning from './scores/morning.mid?url&inline'
import galop from './scores/galop.mid?url&inline'
import mutopia69 from './scores/mutopia-69.mid?url&inline'
import mutopia76 from './scores/mutopia-76.mid?url&inline'
import mutopia77 from './scores/mutopia-77.mid?url&inline'
import mutopia74 from './scores/mutopia-74.mid?url&inline'
import mutopia794 from './scores/mutopia-794.mid?url&inline'
import mutopia203 from './scores/mutopia-203.mid?url&inline'
import mutopia2164 from './scores/mutopia-2164.mid?url&inline'
import mutopia202 from './scores/mutopia-202.mid?url&inline'
import mutopia224 from './scores/mutopia-224.mid?url&inline'
import mutopia295 from './scores/mutopia-295.mid?url&inline'
import mutopia1778 from './scores/mutopia-1778.mid?url&inline'
import mutopia204 from './scores/mutopia-204.mid?url&inline'
import mutopia206 from './scores/mutopia-206.mid?url&inline'
import mutopia219 from './scores/mutopia-219.mid?url&inline'
import mutopia221 from './scores/mutopia-221.mid?url&inline'

export const levels = [
  'First steps',
  'Beginner',
  'Elementary',
  'Late beginner',
  'Early intermediate',
  'Intermediate',
  'Advanced',
]
export const skills = [
  'Finger independence',
  'Scales',
  'Chords & inversions',
  'Rhythm & coordination',
  'Arpeggios',
]
const pitches: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
export function pitch(name: string) {
  const [, letter, accidental, octave] = /^([A-G])([#b]?)(\d?)$/.exec(name)!
  return (
    12 * (1 + Number(octave || 4)) +
    pitches[letter] +
    (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0)
  )
}
export const label = (p: number) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][p % 12] +
  (Math.floor(p / 12) - 1)
// Bar lines are explicit. Tokens are pitches (+ joins a chord) followed by optional :quarter-note length.
export function arrange(right: string, left: string, bpm: number, beats: number): Score {
  const notes: NoteEvent[] = []
  const unit = 60 / bpm
  const melody = right.split('|')
  const bass = left.split('|')
  function line(text: string, bar: number, hand: Hand) {
    let beat = 0
    for (const token of text.trim().split(/\s+/).filter(Boolean)) {
      const [keys, value] = token.split(':')
      const count = value ? Number(value) : 1
      if (keys !== '-')
        for (const key of keys.split('+'))
          notes.push({
            p: pitch(key),
            t: (bar * beats + beat) * unit,
            d: count * unit,
            v: hand === 'Right' ? 0.82 : 0.55,
            bar,
            hand,
            track: hand === 'Right' ? 0 : 1,
          })
      beat += count
    }
    if (beat > beats) throw Error('Measure too long: ' + text)
  }
  const bars = melody.map((text, i) => {
    line(text, i, 'Right')
    line(bass[i % bass.length], i, 'Left')
    return {
      t: i * beats * unit,
      end: (i + 1) * beats * unit,
      beats,
      unit: 4,
      pulse: Array.from({ length: beats }, (_, j) => (i * beats + j) * unit),
    }
  })
  notes.sort((a, b) => a.t - b.t)
  return { notes, bars, tempos: [{ t: 0, bpm }], pedal: [], tracks: ['Right hand', 'Left hand'] }
}
export const catalog: Piece[] = []
// Credits travel with the exact arrangement and remain available offline.
export const manifest: Record<
  string,
  {
    composer: string
    composition: string
    source: string
    edition: string
    arranger: string
    license: string
    attribution: string
    label?: string
  }
> = {}
function add(
  title: string,
  composer: string,
  source: string,
  level: number,
  key: string,
  score: Score,
  skill: string,
  genre: string,
  exercise?: { tip: string; goal: string; fingers: string },
  credits?: Pick<
    (typeof manifest)[string],
    'edition' | 'arranger' | 'license' | 'attribution' | 'label'
  >,
) {
  const art = catalog.length
  const id = 'piece-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  manifest[id] = {
    composer,
    composition: title,
    source,
    ...(credits ?? {
      edition: exercise ? 'Original exercise' : 'Original practice piece',
      arranger: 'The Piano Uncle',
      license: 'MIT License',
      attribution: title + ' by The Piano Uncle',
    }),
  }
  catalog.push({
    id,
    title,
    composer,
    source,
    level: levels[level],
    key,
    bpm: Math.round(score.tempos[0].bpm),
    score,
    length: score.bars.at(-1)!.end,
    art,
    skill,
    genre,
    ...exercise,
  })
}
// These offline editions use track 0 for the right hand, including crossovers.
function classical(
  file: string,
  title: string,
  composer: string,
  source: string,
  level: number,
  key: string,
  skill: string,
  edition: string,
  arranger: string,
  license: string,
  label = 'Complete score',
) {
  const bytes = Uint8Array.from(atob(file.split(',')[1]), (c) => c.charCodeAt(0))
  const score = assign(decode(bytes).score, 'track:0')
  add(title, composer, source, level, key, score, skill, 'Classical', undefined, {
    edition,
    arranger,
    license,
    label,
    attribution: [title, composer, arranger].join(' · '),
  })
}
const pd = 'Public domain'
const cc0 = 'CC0 1.0'
const beethoven = 'Ludwig van Beethoven'
classical(
  joy,
  'Ode to Joy',
  beethoven,
  'Symphony No. 9, finale (1824)',
  1,
  'C major',
  'Five-finger patterns',
  'Noctave · Hymne à la joie and Mutopia 528 (Peter Chubb)',
  'Noctave · Reprise adapted by The Piano Uncle',
  'CC0 1.0 and public domain sources · project reprise: MIT License',
  'Theme and reprise',
)
classical(
  elise,
  'Für Elise',
  beethoven,
  'Bagatelle WoO 59 (1810)',
  5,
  'A minor',
  'Arpeggios',
  'Mutopia 931 · Breitkopf & Härtel, 1888',
  'Typeset by Stelios Samelis',
  pd,
)
classical(
  gymnopedie,
  'Gymnopédie No. 1',
  'Erik Satie',
  'Trois Gymnopédies (1888)',
  4,
  'D major',
  'Chords & inversions',
  'Mutopia 37 · Dover edition',
  'Typeset by Evin Robertson',
  pd,
)
classical(
  minuet,
  'Minuet in G',
  'Christian Petzold',
  'Notebook for Anna Magdalena Bach (1725), BWV Anh. 114',
  3,
  'G major',
  'Rhythm & coordination',
  'Mutopia 75 · Bach-Gesellschaft',
  'Typeset by Allen Garvin',
  pd,
)
classical(
  prelude,
  'Prelude in C Major',
  'Johann Sebastian Bach',
  'Well-Tempered Clavier I, BWV 846 (1722)',
  4,
  'C major',
  'Arpeggios',
  'Mutopia 5',
  'Typeset by Tobias Erbsland',
  pd,
)
classical(
  lullaby,
  'Brahms’ Lullaby',
  'Johannes Brahms',
  'Wiegenlied, Op. 49 No. 4 (1868)',
  2,
  'C major',
  'Rhythm & coordination',
  'Noctave · Berceuse, Op. 49 No. 4',
  'Arranged by Noctave',
  cc0,
  'Piano arrangement',
)

classical(
  morning,
  'Morning Mood',
  'Edvard Grieg',
  'Peer Gynt Suite No. 1, Op. 46 No. 1',
  5,
  'E major',
  'Chords & inversions',
  'Noctave · G. Schirmer, 1900',
  'Piano version by Grieg',
  cc0,
)

classical(
  galop,
  'Can-Can',
  'Jacques Offenbach',
  'Orphée aux enfers, Galop infernal',
  6,
  'D major',
  'Rhythm & coordination',
  'Noctave · Heugel et Cie, 1862',
  'Piano edition transcribed by Noctave',
  cc0,
)

// Complete MIDI editions published by the Mutopia Project.
classical(mutopia69, 'Prelude in C Minor, BWV 926', 'Johann Sebastian Bach', 'BWV 926', 4, 'C minor', 'Arpeggios', 'Mutopia 69', 'Typeset by Allen Garvin', pd)
classical(mutopia76, 'Minuet in G Minor', 'Christian Petzold', 'BWV Anh. 115', 3, 'G minor', 'Rhythm & coordination', 'Mutopia 76', 'Typeset by Allen Garvin', pd)
classical(mutopia77, 'Minuet in G, BWV Anh. 116', 'Attributed to Johann Sebastian Bach', 'BWV Anh. 116', 3, 'G major', 'Rhythm & coordination', 'Mutopia 77', 'Typeset by Allen Garvin', pd)
classical(mutopia74, 'Minuet in F, BWV Anh. 113', 'Attributed to Johann Sebastian Bach', 'BWV Anh. 113', 3, 'F major', 'Rhythm & coordination', 'Mutopia 74', 'Typeset by Allen Garvin', pd)
classical(mutopia794, 'Waltz in A-flat, Op. 39 No. 15', 'Johannes Brahms', 'Op. 39 No. 15', 4, 'A-flat major', 'Chords & inversions', 'Mutopia 794', 'Typeset by Brian D. Rude', pd)
classical(mutopia203, 'Arabesque, Op. 100 No. 2', 'Friedrich Burgmüller', '25 Études faciles, Op. 100 No. 2', 4, 'A minor', 'Scales', 'Mutopia 203', 'Typeset by Bas Wassink', pd)
classical(mutopia2164, 'Waltz in G, Op. 39 No. 10', 'Johannes Brahms', 'Op. 39 No. 10', 5, 'G major', 'Rhythm & coordination', 'Mutopia 2164', 'Typeset by John Mamoun', pd)
classical(mutopia202, 'La Candeur, Op. 100 No. 1', 'Friedrich Burgmüller', '25 Études faciles, Op. 100 No. 1', 3, 'C major', 'Five-finger patterns', 'Mutopia 202', 'Typeset by Bas Wassink', pd)
classical(mutopia224, 'Consolation, Op. 100 No. 13', 'Friedrich Burgmüller', '25 Études faciles, Op. 100 No. 13', 4, 'C major', 'Chords & inversions', 'Mutopia 224', 'Typeset by Bas Wassink', pd)
classical(mutopia295, 'Pathétique Sonata, Adagio', 'Ludwig van Beethoven', 'Sonata No. 8, Op. 13, second movement', 6, 'A-flat major', 'Chords & inversions', 'Mutopia 295', 'Typeset by Chris Sawer', pd)
classical(mutopia1778, 'Clair de Lune', 'Claude Debussy', 'Suite bergamasque, L. 75', 6, 'D-flat major', 'Chords & inversions', 'Mutopia 1778', 'Typeset by Keith OHara', pd)
classical(mutopia204, 'Sinfonia No. 5, BWV 791', 'Johann Sebastian Bach', 'BWV 791', 6, 'E-flat major', 'Finger independence', 'Mutopia 204', 'Typeset by Olivier Vermersch', pd)
classical(mutopia206, 'Sinfonia No. 13, BWV 799', 'Johann Sebastian Bach', 'BWV 799', 6, 'A minor', 'Finger independence', 'Mutopia 206', 'Typeset by Olivier Vermersch', pd)
classical(mutopia219, 'La Petite Réunion, Op. 100 No. 4', 'Friedrich Burgmüller', '25 Études faciles, Op. 100 No. 4', 4, 'C major', 'Rhythm & coordination', 'Mutopia 219', 'Typeset by Bas Wassink', pd)
classical(mutopia221, 'Tendre Fleur, Op. 100 No. 10', 'Friedrich Burgmüller', '25 Études faciles, Op. 100 No. 10', 4, 'D major', 'Rhythm & coordination', 'Mutopia 221', 'Typeset by Bas Wassink', pd)

export function editionLabel(piece: Piece) {
  if (!piece.id.startsWith('piece-') || piece.goal) return ''
  return manifest[piece.id]?.label ?? 'Simplified arrangement'
}
function drill(
  group: number,
  i: number,
  title: string,
  right: string,
  left: string,
  goal: string,
  tip: string,
  fingers: string,
  key = 'C major',
) {
  const bpm = 56 + i * 6
  add(
    title,
    'The Piano Uncle',
    'Original exercise',
    Math.min(4, i + (group > 0 ? 1 : 0)),
    key,
    arrange(right + '|' + right, left, bpm, 4),
    skills[group],
    'Exercise',
    { goal, tip, fingers },
  )
}
drill(
  0,
  0,
  'Five fingers on C',
  'C D E F|G F E D|C:4',
  '',
  'Keep all five notes even.',
  'Relax your wrist between repetitions.',
  'RH 1 2 3 4 5 4 3 2 1',
)
drill(
  0,
  1,
  'Mirror motion',
  'C D E F|G F E D',
  'C3 B2 A2 G2|F2 G2 A2 B2',
  'Move outwards together.',
  'Start both thumbs on C.',
  'Both 1 2 3 4 5 4 3 2',
)
drill(
  0,
  2,
  'Skip a key',
  'C E D F|E G F D',
  'C3:2 G2:2',
  'Recognize thirds.',
  'Keep your hand over five keys.',
  'RH 1 3 2 4 3 5 4 2',
)
drill(
  0,
  3,
  'Quiet fourth finger',
  'E F E F|G F G F',
  'C3:2 E3:2|G3:2 E3:2',
  'Control the fourth finger.',
  'Use small movements.',
  'RH 3 4 3 4 5 4 5 4',
)
;['C D E F G A B C5', 'G A B C5 D5 E5 F#5 G5', 'A3 B3 C D E F G A', 'D E F G A Bb C#5 D5'].forEach(
  (s, i) => {
    const key = ['C major', 'G major', 'A minor', 'D minor'][i]
    const p = s.split(' ')
    const r = [...p, ...p.slice(0, -1).reverse(), 'C']
      .map((n, j) => (j === 15 ? '-' : n + (j % 4 === 3 ? '|' : ' ')))
      .join('')
    drill(
      1,
      i,
      key + (i === 3 ? ' harmonic' : '') + ' scale',
      r,
      '',
      'Play one octave smoothly.',
      'Prepare the thumb before crossing.',
      'RH 1 2 3 1 2 3 4 5, then reverse',
      key,
    )
  },
)
drill(
  2,
  0,
  'Major triads',
  'C+E+G:2 F+A+C5:2|G+B+D5:2 C+E+G:2',
  '',
  'Find three major shapes.',
  'Land all three keys together.',
  'RH 1 3 5',
)
drill(
  2,
  1,
  'Minor colors',
  'A3+C+E:2 D+F+A:2|E+G+B:2 A3+C+E:2',
  'A2:2 D3:2|E3:2 A2:2',
  'Recognize minor triads.',
  'Listen for the lowered third.',
  'RH 1 3 5',
  'A minor',
)
drill(
  2,
  2,
  'Turn the triad',
  'C+E+G:2 E+G+C5:2|G+C5+E5:2 E+G+C5:2',
  'C3:4',
  'Learn two inversions.',
  'Follow the common tones.',
  'RH 135 · 125 · 135 · 125',
)
drill(
  2,
  3,
  'Close harmony',
  'C+E+G D+F+A E+G+B F+A+C5|G+B+D5 F+A+C5 E+G+B D+F+A',
  'C3 D3 E3 F3|G3 F3 E3 D3',
  'Coordinate chords with bass.',
  'Move the whole forearm.',
  'RH 135 · LH 54321234',
)
drill(
  3,
  0,
  'Steady pulse',
  'C C E E|G G E E',
  'C3:2 G2:2',
  'Count four beats.',
  'Tap your foot with the bass.',
  'RH 1133 5533',
)
drill(
  3,
  1,
  'Two against one',
  'C:0.5 D:0.5 E:0.5 F:0.5 G:0.5 F:0.5 E:0.5 D:0.5',
  'C3 G2 C3 G2',
  'Fit two attacks to each beat.',
  'Count one and two and.',
  'RH 12345432',
)
drill(
  3,
  2,
  'Offbeats',
  '- G - G|- E - E',
  'C3 - G2 -',
  'Alternate hands.',
  'Count rests aloud.',
  'LH 1 5 · RH 5 3',
)
drill(
  3,
  3,
  'Long and short',
  'C:1.5 D:0.5 E:1.5 F:0.5|G:1.5 F:0.5 E:1.5 D:0.5',
  'C3 E3 G3 E3',
  'Place dotted rhythms precisely.',
  'Count eighth notes internally.',
  'RH 12345432',
)
drill(
  4,
  0,
  'Broken thirds',
  'C E G E|F A C5 A',
  'C3:4|F3:4',
  'Outline two triads.',
  'Keep a round hand shape.',
  'RH 1353',
)
drill(
  4,
  1,
  'Rolling bass',
  'E:2 G:2|A:2 F:2',
  'C3 G3 E3 G3|F2 C3 A2 C3',
  'Keep the melody above the bass.',
  'Play the left hand quietly.',
  'LH 5131',
)
drill(
  4,
  2,
  'Octave arches',
  'C E G C5|G E C:2',
  'C3:2 G2:2',
  'Extend an arpeggio to an octave.',
  'Let your wrist follow your thumb.',
  'RH 1235321',
)
drill(
  4,
  3,
  'Changing tides',
  'E:1.5 G:0.5 A G|F:1.5 A:0.5 G E',
  'C3 E3 G3 E3|F2 A2 C3 A2',
  'Keep the bass moving under a syncopated line.',
  'Practice each hand separately first.',
  'LH 5313',
)
