import { useEffect, useMemo, useState } from 'react'
import { advise, type Advised } from '../agent/advise'
import { learn, type Taste } from '../agent/taste'
import type { Data } from './useWardrobe'
import { seasonOn } from './weather'

/** What he buys now he wears in the weeks after, so the month decides and not the forecast */
const soon = () => seasonOn(new Date(Date.now() + 14 * 86_400_000), undefined)

let last: { owned: unknown; weights: unknown; answers: unknown; made: Advised } | undefined

/** What to buy next. It takes a moment on a phone, so it is made after the screen is there, and kept for the other screens. */
export function useAdvice(data: Data): { made?: Advised; taste: Taste; busy: boolean } {
  const { owned, answers, settings: { weights } } = data, taste = useMemo(() => learn(answers), [answers]), [, again] = useState(0)
  const fits = last?.owned === owned && last.weights === weights && last.answers === answers
  useEffect(() => {
    if (fits) return
    const t = setTimeout(() => { last = { owned, weights, answers, made: advise(owned, weights, answers, taste, soon()) }; again(n => n + 1) }, 40)
    return () => clearTimeout(t)
  }, [fits, owned, weights, answers, taste])
  return { made: last?.made, taste, busy: !fits }
}
