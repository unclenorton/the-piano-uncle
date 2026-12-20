import { z } from 'zod'

// Stable keys shared by the course, practice results and imported annotations.
export const paths = {
  Intervals: ['keys', 'steps', 'jumps', 'quality'],
  Rhythm: ['pulse', 'subdivision', 'dotted', 'syncopation'],
  Scales: ['five', 'crossing', 'accidentals', 'minor'],
  'Chord construction': ['thirds', 'major-triads', 'minor-triads', 'sevenths'],
  Inversions: ['root', 'first', 'second', 'leading'],
  Harmony: ['tonic', 'dominant', 'cadence', 'two-five-one'],
  'Sight-reading': ['treble', 'bass', 'reading', 'coordination'],
  'Ear training': ['direction', 'distances', 'colors', 'echo'],
} as const
export type Concept = keyof typeof paths
export const concepts = Object.keys(paths) as Concept[]
export const concept = z.enum(concepts)
export const lessonIds = Object.values(paths).flat()
export const lessonId = z.enum(lessonIds)
export type LessonId = z.infer<typeof lessonId>
export const stages = ['First steps', 'Beginner', 'Elementary', 'Early intermediate']
