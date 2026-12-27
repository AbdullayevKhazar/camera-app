export const products = {
  monthly: 'Monthly',
  yearly: 'Yearly',
  lifetime: 'Lifetime',
} as const;
const legacyProducts = {
  camera_pro_monthly: 'Monthly',
  camera_pro_annual: 'Annual',
  camera_pro_lifetime: 'Lifetime',
} as const;

export function productLabel(id: string) {
  if (Object.hasOwn(products, id)) return products[id as keyof typeof products];
  if (Object.hasOwn(legacyProducts, id)) return legacyProducts[id as keyof typeof legacyProducts];
}

type Entitlement = { isActive: boolean; expirationDate: string | null };

export function proEntitlement(active: Record<string, Entitlement> | undefined) {
  // A migration must never shorten a previous grant, including lifetime.
  const grants = [active?.qevrion_pro, active?.pro];
  let best: Entitlement | undefined;
  for (const grant of grants) {
    if (!grant?.isActive) continue;
    if (grant.expirationDate === null) return grant;
    const end = Date.parse(grant.expirationDate);
    if (Number.isFinite(end) && (!best || end > Date.parse(best.expirationDate!))) best = grant;
  }
  return best;
}
export const week = 7 * 86400000;
export function access(firstSeen: string, requestDate: string, now: number, pro?: Entitlement) {
  const server = Date.parse(requestDate);
  const first = Date.parse(firstSeen);
  const time = Math.max(now, server);
  const paid =
    !!pro?.isActive && (pro.expirationDate === null || Date.parse(pro.expirationDate) > time);
  const trial = first <= server && now >= server - 300000 && time < first + week;
  return {
    enabled: paid || trial,
    // A finite millisecond timestamp also crosses the native bridge. Zero
    // denies access. Lifetime and verified internal grants have no expiry.
    until: Math.max(
      trial ? first + week : 0,
      paid ? (pro?.expirationDate ? Date.parse(pro.expirationDate) : Number.MAX_SAFE_INTEGER) : 0,
    ),
    paid,
    days: trial ? Math.ceil((first + week - time) / 86400000) : 0,
  };
}
