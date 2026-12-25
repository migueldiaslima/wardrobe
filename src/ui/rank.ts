import type { PurchaseReport } from '../types'

/** Best verdict first, then most points. When two add about the same, the cheaper one per outfit wins. */
export function rankReports(reports: PurchaseReport[]): PurchaseReport[] {
  const order = { buy: 0, maybe: 1, skip: 2 }
  const points = (r: PurchaseReport) => Math.round(r.gain * 10)
  const price = (r: PurchaseReport) => r.costPerOutfit ?? Infinity
  return [...reports].sort((a, b) => order[a.verdict] - order[b.verdict] || points(b) - points(a) || (a.need && b.need ? b.efficiency - a.efficiency : 0) || (price(a) === price(b) ? 0 : price(a) - price(b)))
}
