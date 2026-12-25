export const products = {
  camera_pro_monthly: 'Monthly',
  camera_pro_annual: 'Annual',
  camera_pro_lifetime: 'Lifetime',
} as const;
export const week = 7 * 86400000;
export function access(
  firstSeen: string,
  requestDate: string,
  now: number,
  pro?: { isActive: boolean; expirationDate: string | null },
) {
  const server = Date.parse(requestDate);
  const first = Date.parse(firstSeen);
  const time = Math.max(now, server);
  const paid =
    !!pro?.isActive && (pro.expirationDate === null || Date.parse(pro.expirationDate) > time);
  const trial = first <= server && now >= server - 300000 && time < first + week;
  return {
    enabled: paid || trial,
    paid,
    days: trial ? Math.ceil((first + week - time) / 86400000) : 0,
  };
}
