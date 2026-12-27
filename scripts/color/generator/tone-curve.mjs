// Each half runs from its endpoint (u=0) to the pivot (u=1).
// Endpoint slope 1-depth, pivot slope contrast. Exponent controls extent.
function segment(u, depth, softness, contrast) {
  return u + (contrast - 1) * (u - 1) * u ** 2 - depth * u * (1 - u) ** (2 + 6 * softness);
}

export function toneCurve(x, tone) {
  const { pivot, contrast, toe, softness, shoulder, rollOff, blackPoint, lift, whitePoint } = tone;
  const t =
    x <= pivot
      ? pivot * segment(x / pivot, toe, softness, contrast)
      : 1 - (1 - pivot) * segment((1 - x) / (1 - pivot), shoulder, rollOff, contrast);
  const lifted = t + lift * (1 - t) ** 2;
  return blackPoint + (whitePoint - blackPoint) * lifted;
}
