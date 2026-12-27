// Geometry is independent of panel visibility, capture mode and recording state.
export function cameraLayoutMetrics(
  width: number,
  height: number,
  insets: { top: number; bottom: number; left: number; right: number },
  fontScale: number,
  sizes: { minimumTarget: number; button: { shutter: number }; screenHorizontalPadding: number },
  panelTravel: number,
) {
  const edge = Math.max(insets.left, insets.right);
  const safeWidth = width - 2 * edge;
  const safeHeight = height - insets.top - insets.bottom;
  const target = sizes.minimumTarget;
  const capture = sizes.button.shutter;
  const gap = safeHeight < target * 12 ? 4 : 8;
  const margin = safeWidth < target * 8 ? 8 : sizes.screenHorizontalPadding;
  const available = safeWidth - 2 * margin;
  const compact = safeHeight < target * 11 && available >= capture + target * 10;
  const rowWidth = Math.min(available, compact ? capture + target * 3 : target * 8);
  // Horizontal scrolling remains available for accessibility sizes.
  const modeHeight = Math.max(48, Math.ceil(20 * fontScale) + 8);
  const selectorWidth = compact
    ? Math.min(target * 5, (available - rowWidth) / 2 - gap)
    : Math.min(available, target * 5);
  const bottomHeight = compact
    ? Math.max(capture, modeHeight)
    : capture + modeHeight + target + 2 * gap;
  return {
    edge,
    margin,
    gap,
    compact,
    rowWidth,
    modeHeight,
    selectorWidth,
    bottomHeight,
    panelSpace: Math.max(0, safeHeight - target - bottomHeight - 3 * gap - panelTravel),
    previewBottom: compact ? insets.bottom : insets.bottom + capture + gap,
  };
}
