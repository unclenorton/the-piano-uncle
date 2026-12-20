import { z } from 'zod'
import { lessonId } from './concepts'
import type { SongGuidance, Excerpt } from './guidance'
import type { AIResult, Provider, ProviderInput } from './ai'
export type Hand = 'Left' | 'Right'
export interface NoteEvent {
  id?: string
  p: number
  t: number
  d: number
  v: number
  hand: Hand
  track: number
  bar: number
}
export type TempoMap = { t: number; bpm: number }[]
export interface Bar {
  t: number
  end: number
  beats: number
  unit: number
  pulse: number[]
}
export interface Score {
  notes: NoteEvent[]
  bars: Bar[]
  tempos: TempoMap
  pedal: { t: number; down: boolean; track: number }[]
  tracks: string[]
}
export const meta = z.object({
  id: z.string(),
  title: z.string(),
  composer: z.string(),
  level: z.string(),
  genre: z.string(),
  key: z.string(),
  skill: z.string(),
  bpm: z.number().positive(),
  length: z.number().positive(),
  art: z.number().int().nonnegative(),
  source: z.string(),
  tip: z.string().optional(),
  goal: z.string().optional(),
  fingers: z.string().optional(),
})
export type Song = z.infer<typeof meta>
export type Piece = Song & { score?: Score }
export const practice = z.object({
  mode: z.enum(['Listen', 'Learn', 'Perform']),
  hand: z.enum(['Both', 'Left', 'Right']),
  speed: z.number().min(25).max(150),
  start: z.number().min(0),
  end: z.number().positive(),
  window: z.number().positive(),
  tight: z.number().positive(),
  mapping: z.string(),
})
export type PracticeSession = z.infer<typeof practice>
export const result = practice.extend({
  id: z.string(),
  date: z.number(),
  seconds: z.number().nonnegative(),
  expected: z.number(),
  correct: z.number(),
  extra: z.number(),
  early: z.number(),
  late: z.number(),
  weak: z.array(z.number()),
  focus: lessonId.optional(),
  complete: z.boolean(),
})
export type PracticeResult = z.infer<typeof result>
const resume = z.object({
  t: z.number(),
  speed: z.number(),
  hand: practice.shape.hand,
  mode: practice.shape.mode,
  view: z.boolean(),
  from: z.number(),
  to: z.number(),
  loop: z.boolean(),
  mapping: z.string(),
})
export const lessonProgress = z.object({ checked: z.boolean(), played: z.boolean() })
export type LessonProgress = z.infer<typeof lessonProgress>
// PX-S1100 user guide, Tone List (EN-56). Bank 0, zero-based Program Change.
export const casioTones = [
  'Grand Piano Concert',
  'Grand Piano Bright',
  'Grand Piano Mellow',
  'Rock Piano',
  'Jazz Piano',
  'Electric Piano',
  'Digital E.Piano 1',
  'Digital E.Piano 2',
  '60’s E.Piano',
  'Harpsichord',
  'Vibraphone',
  'Strings 1',
  'Strings 2',
  'Pipe Organ',
  'Jazz Organ',
  'Electric Organ 1',
  'Electric Organ 2',
]
const midiPlayback = z.object({
  program: z.number().int().min(0).max(casioTones.length - 1).nullable(),
  velocity: z.number().int().min(50).max(120),
})
export type MidiPlayback = z.infer<typeof midiPlayback>
export const defaultPlayback: MidiPlayback = { program: null, velocity: 100 }
export const library = z.object({
  lessons: z.partialRecord(lessonId, lessonProgress).default({}),
  lastLesson: lessonId.optional(),
  favorites: z.array(z.string()),
  collections: z.array(z.object({ name: z.string().min(1), ids: z.array(z.string()) })),
  history: z.array(result),
  recent: z.array(z.string()),
  resume: z.record(z.string(), resume),
  settings: z.object({
    input: z.string(),
    output: z.string(),
    midiPlayback: z.record(z.string(), midiPlayback).default({}),
    usb: z.number(),
    bluetooth: z.number(),
    wireless: z.boolean(),
    window: z.number().positive(),
    tight: z.number().positive(),
    names: z.boolean(),
    fingerNumbers: z.boolean().default(true),
    showTips: z.boolean().default(true),
    click: z.boolean(),
    count: z.boolean(),
    midiShortcuts: z.boolean().default(false),
  }),
})
export type Library = z.infer<typeof library>
export const initial: Library = {
  lessons: {},
  favorites: [],
  collections: [],
  history: [],
  recent: [],
  resume: {},
  settings: {
    input: 'auto',
    output: '',
    midiPlayback: {},
    usb: 0,
    bluetooth: 0,
    wireless: false,
    window: 150,
    tight: 60,
    names: false,
    fingerNumbers: true,
    showTips: true,
    click: false,
    count: true,
    midiShortcuts: false,
  },
}
export interface Bridge {
  load(): Promise<{ data: Library; imports: Song[] }>
  save(data: Library): Promise<void>
  checkpoint(data: Library): void
  add(song: Song, file: Uint8Array): Promise<void>
  read(id: string): Promise<Uint8Array>
  remove(id: string): Promise<void>
  guidance(id: string, mapping: string): Promise<SongGuidance | undefined>
  saveGuidance(id: string, data: SongGuidance): Promise<void>
  aiSettings(): Promise<Provider | undefined>
  configureAI(config: ProviderInput | null): Promise<Provider | undefined>
  reviewAI(passages: Excerpt[]): Promise<AIResult>
  cancelAI(): Promise<void>
  backup(): Promise<boolean>
  restore(): Promise<boolean>
  fullscreen(): void
}
declare global {
  interface Window {
    piano: Bridge
  }
}
