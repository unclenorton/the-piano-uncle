import { z } from 'zod'
import { lessonId } from './concepts'
import type { Analysis, Excerpt, SongGuidance } from './guidance'

export function loopback(url: URL) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
}
export const provider = z.object({
  url: z
    .string()
    .trim()
    .max(1024)
    .transform((value, ctx) => {
      let url: URL
      try {
        url = new URL(value)
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Invalid URL' })
        return z.NEVER
      }
      if (
        (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url))) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'Enter an HTTPS base URL without credentials or query parameters.',
        })
        return z.NEVER
      }
      return url.href.replace(/\/+$/, '')
    }),
  model: z.string().trim().min(1).max(160),
})
export type Provider = z.infer<typeof provider> & { hasKey: boolean }
export const providerInput = provider.extend({ key: z.string().trim().max(4096) })
export type ProviderInput = z.infer<typeof providerInput>

const response = z
  .object({
    reviews: z
      .array(
        z
          .object({
            choice: z.number().int().nonnegative(),
            bar: z.number().int().nonnegative(),
            lesson: lessonId,
            tip: z.string().trim().min(1).max(600),
          })
          .strict(),
      )
      .max(4),
  })
  .strict()
export type Reviews = z.infer<typeof response>['reviews']
export type AIResult = { reviews: Reviews } | { error: string } | { cancelled: true }
export function parseReviews(raw: unknown, excerpts: Excerpt[]): Reviews {
  const { reviews } = response.parse(raw)
  if (
    reviews.length !== excerpts.length ||
    reviews.some((r, i) => {
      const p = excerpts[i]
      return (
        !p.choices[r.choice] ||
        !p.lessons.includes(r.lesson) ||
        !p.events.some((n) => n[0] === r.bar)
      )
    })
  )
    throw Error('Invalid passage reference')
  return reviews
}

// A proposed sequence is valid as a whole. Mixing it with a manually chosen
// finger can assign two simultaneous keys to one finger. Keep the edited
// hand's current sequence for this passage when replacing suggestions.
function preserveEditedHands(
  draft: SongGuidance,
  fingers: SongGuidance['fingers'],
  passages: Analysis['passages'],
) {
  for (const { ids, excerpt } of passages) {
    const edited = new Set(
      ids.flatMap((id, i) => (draft.edits.fingers[id] ? [excerpt.events[i][4]] : [])),
    )
    ids.forEach((id, i) => {
      if (!edited.has(excerpt.events[i][4])) return
      if (draft.fingers[id]) fingers[id] = draft.fingers[id]
      else delete fingers[id]
    })
  }
}
export function reapplyOffline(draft: SongGuidance, analysis: Analysis): SongGuidance {
  const fingers = { ...analysis.guide.fingers }
  preserveEditedHands(draft, fingers, analysis.passages)
  return { ...analysis.guide, fingers, edits: draft.edits }
}

export function applyReviews(
  draft: SongGuidance,
  analysis: Analysis,
  reviews: Reviews,
): SongGuidance {
  const fingers = { ...draft.fingers },
    bars = { ...draft.bars }
  reviews.forEach(({ choice, bar, tip, lesson }, i) => {
    const { ids, excerpt } = analysis.passages[i]
    ids.forEach((id, j) => {
      const f = excerpt.choices[choice][j]
      if (f !== null) fingers[id] = f
    })
    bars[bar] = { tip, lesson }
  })
  preserveEditedHands(draft, fingers, analysis.passages)
  return { ...draft, fingers, bars }
}
