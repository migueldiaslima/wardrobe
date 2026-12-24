import type { PurchaseReport } from '../types'

/** Most points first. When two add about the same, the cheaper one per outfit wins. */
export function rankReports(reports: PurchaseReport[]): PurchaseReport[] {
  const points = (r: PurchaseReport) => Math.round(r.gain * 10)
  const price = (r: PurchaseReport) => r.costPerOutfit ?? Infinity
  return [...reports].sort((a, b) => points(b) - points(a) || (price(a) === price(b) ? 0 : price(a) - price(b)))
}
