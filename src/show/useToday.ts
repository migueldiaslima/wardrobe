import { useEffect, useMemo, useState } from 'react'
import type { Occasion, Season } from '../types'
import { occasionFor } from '../ui/today'
import { lineUp, week, type Shown } from './plan'
import type { Data } from './useWardrobe'
import { dayKey, forecast, seasonOn, type Forecast } from './weather'

/** What he chose by hand, for the day on screen. `day` counts from today. */
interface Mine { day: number; occasion?: Occasion; season?: Season; look?: Shown }

/** Which looks stand on the Today screen, and why. */
export function useToday({ owned, settings, has, loaded }: Data) {
  const [today, setToday] = useState(() => new Date()), [sky, setSky] = useState<Forecast>(), [mine, setMine] = useState<Mine>({ day: 0 })
  useEffect(() => {
    // Open since yesterday
    const seen = () => { if (!document.hidden) setToday(d => (dayKey(d) === dayKey(new Date()) ? d : new Date())) }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [])
  const city = settings.city
  useEffect(() => {
    let live = true
    setSky(undefined)
    if (city) void forecast(city).then(f => { if (live) setSky(f) })
    return () => { live = false }
  }, [city?.lat, city?.lon, dayKey(today)])

  const date = useMemo(() => new Date(today.getFullYear(), today.getMonth(), today.getDate() + mine.day), [today, mine.day])
  const occasion = mine.occasion ?? occasionFor(date, settings.weights), season = mine.season ?? seasonOn(date, sky)
  const list = useMemo(() => {
    if (!loaded) return []
    const l = lineUp(owned, settings, has, occasion, season, date)
    // The look he picked in the week or in the wardrobe stands in the middle
    return mine.look ? [mine.look, ...l.filter(s => s.key !== mine.look!.key)].slice(0, 9) : l
  }, [loaded, owned, settings, has, occasion, season, date, mine.look])
  const days = useMemo(() => {
    if (!loaded) return []
    return week(owned, settings, has, settings.weights, today, d => seasonOn(d, sky), lineUp(owned, settings, has, occasionFor(today, settings.weights), seasonOn(today, sky), today, 1)[0])
  }, [loaded, owned, settings, has, today, sky])
  const looks = useMemo(() => new Map([...days.flatMap(d => (d.look ? [d.look] : [])), ...list].map(s => [s.key, s])), [days, list])
  return { date, occasion, season, list, days, looks, mine, setMine, city, warmth: sky?.days[dayKey(date)] }
}
export type Day = ReturnType<typeof useToday>
