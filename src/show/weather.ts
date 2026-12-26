import type { City, Season } from '../types'
import { seasonFor } from '../ui/today'

// Cold or warm, from the forecast for the city he typed. Open-Meteo: free for private use, no key, no account.
// It gets the coordinates of that city and nothing else.

/** From this many degrees at the warmest moment of the day, a layer is too much. */
export const WARM = 20
const DAYS = 7, KEEP = 3 * 3_600_000, AT = 'wardrobe-forecast'

export interface Forecast { lat: number; lon: number; at: number; /** yyyy-mm-dd to how warm it feels at most */ days: Record<string, number> }

async function ask(url: string): Promise<any> {
  const res = await fetch(url).catch(() => { throw new Error('No connection to the weather service.') })
  if (!res.ok) throw new Error('The weather service does not answer. Try again later.')
  return res.json()
}

/** Places with this name, the best known first. */
export async function findCity(name: string): Promise<(City & { where: string })[]> {
  const q = name.trim()
  if (q.length < 2) return []
  const r = await ask(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=4&language=en&format=json`)
  return (r.results ?? []).map((p: any) => ({ name: p.name, lat: p.latitude, lon: p.longitude, where: [p.admin1, p.country].filter(Boolean).join(', ') }))
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The forecast for a city. The last one is used again for a few hours, and for longer without a connection. */
export async function forecast(c: City, now = Date.now()): Promise<Forecast | undefined> {
  let old: Forecast | undefined
  try { old = JSON.parse(localStorage.getItem(AT) ?? 'null') ?? undefined } catch { /* storage blocked */ }
  if (old && (old.lat !== c.lat || old.lon !== c.lon)) old = undefined
  if (old && now - old.at < KEEP) return old
  try {
    const r = await ask(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&daily=apparent_temperature_max&timezone=auto&forecast_days=${DAYS}`)
    const days: Forecast['days'] = {}
    r.daily.time.forEach((t: string, i: number) => { const v = r.daily.apparent_temperature_max[i]; if (typeof v === 'number') days[t] = v })
    const made = { lat: c.lat, lon: c.lon, at: now, days }
    try { localStorage.setItem(AT, JSON.stringify(made)) } catch { /* storage blocked */ }
    return made
  } catch { return old }
}

/** By the forecast when there is one for that day, else by the month. */
export const seasonOn = (d: Date, f?: Forecast): Season => { const t = f?.days[dayKey(d)]; return t === undefined ? seasonFor(d) : t >= WARM ? 'warm' : 'cold' }
