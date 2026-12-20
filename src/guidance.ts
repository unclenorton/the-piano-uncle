import { z } from 'zod'
import { lessonId } from './concepts'

export const importId = z.string().regex(/^m-[a-f0-9]{64}$/)
export const mappingRule = z.string().regex(/^(split:(2[1-9]|[3-9]\d|10[0-8])|track:\d{1,6})$/)
export const mappingKey = (s: string) => s || 'split:60'
const noteKey = z.string().regex(/^\d+:\d+:\d+:\d+$/)
const barKey = z.string().regex(/^\d{1,5}$/)
const finger = z.number().int().min(1).max(5)
const hint = z.object({ tip: z.string().max(600), lesson: lessonId })
export const guidance = z.object({
  mapping: mappingRule,
  fingers: z.record(noteKey, finger),
  bars: z.record(barKey, hint),
  edits: z.object({
    fingers: z.record(noteKey, finger.nullable()),
    tips: z.record(barKey, z.string().max(600)),
  }),
})
export type SongGuidance = z.infer<typeof guidance>
export function fingerAt(g: SongGuidance | undefined, id?: string) {
  if (!g || !id) return
  return Object.hasOwn(g.edits.fingers, id) ? (g.edits.fingers[id] ?? undefined) : g.fingers[id]
}
export function tipAt(g: SongGuidance, bar: number) {
  return g.edits.tips[bar] ?? g.bars[bar]?.tip ?? ''
}

// Only these numeric, passage-relative features cross the provider boundary.
const bar = z.number().int().min(0).max(20000)
const event = z.tuple([
  bar,
  z.number().nonnegative(),
  z.number().int().min(21).max(108),
  z.number().nonnegative(),
  z.enum(['L', 'R']),
])
export const excerpt = z
  .object({
    start: bar,
    end: bar,
    events: z.array(event).min(1).max(96),
    choices: z.array(z.array(finger.nullable()).max(96)).min(1).max(2),
    lessons: z.array(lessonId).min(1).max(8),
  })
  .strict()
  .refine(
    (e) =>
      e.end >= e.start &&
      e.end - e.start <= 1 &&
      e.events.every((n) => n[0] >= e.start && n[0] <= e.end) &&
      e.choices.every((c) => c.length === e.events.length),
  )
export const excerpts = z.array(excerpt).min(1).max(4)
export type Excerpt = z.infer<typeof excerpt>
export type Analysis = { guide: SongGuidance; passages: { excerpt: Excerpt; ids: string[] }[] }
