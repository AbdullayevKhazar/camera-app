import type { Capabilities } from './CameraTools';

export function topBarState({
  ready,
  recording,
  disabled,
  mode,
}: {
  ready: boolean;
  recording: boolean;
  disabled: boolean;
  mode: string;
}) {
  return {
    available: ready && !recording && !disabled,
    tools: ready && !recording && mode === 'SDR',
  };
}

export function lightControl(caps: Capabilities, video: boolean, mode: string) {
  if (mode !== 'SDR') return;
  if (video) return caps.torch ? 'torch' : undefined;
  return caps.flash ? 'flash' : undefined;
}

// Manual.swift accepts the original device key, including its exact punctuation.
// Never synthesize a command by combining independent resolutions and rates.
function parseFormat(key: string) {
  const match = /^([1-9]\d*×[1-9]\d*) · ([1-9]\d*)$/.exec(key);
  if (match?.[1]) return { size: match[1], fps: Number(match[2]) };
}

export function videoFormats(keys: readonly string[] = []) {
  const rows = new Map<string, Map<number, string>>();
  const rates = new Set<number>();
  for (const key of keys) {
    const parsed = parseFormat(key);
    if (!parsed) continue;
    const { size, fps } = parsed;
    const row = rows.get(size) ?? new Map<number, string>();
    row.set(fps, key);
    rows.set(size, row);
    rates.add(fps);
  }
  return { rows: [...rows], rates: [...rates].sort((a, b) => a - b) };
}

export function resolutionLabel(size: string) {
  switch (size) {
    case '3840×2160':
      return '4K';
    case '1920×1080':
      return '1080p';
    case '1280×720':
      return '720p';
    default:
      return size;
  }
}

export function currentFormat(video: boolean, mode: string, key: string, caps: Capabilities) {
  if (!video) return { label: 'JPEG' };
  // Direct.swift fixes both direct modes to 30, without reporting their dimensions.
  if (mode === 'HDR' || mode === 'Apple Log') return { label: mode, fps: 30 };
  if (caps.formats?.includes(key)) {
    const parsed = parseFormat(key);
    if (parsed) return { label: resolutionLabel(parsed.size), fps: parsed.fps };
  }
  return { label: 'SDR' };
}

export function canSelectFormat(
  key: string,
  current: string,
  caps: Capabilities,
  video: boolean,
  mode: string,
  pro: boolean,
  disabled: boolean,
) {
  return (
    !disabled && pro && video && mode === 'SDR' && key !== current && !!caps.formats?.includes(key)
  );
}

export function recordingTime(elapsed: number) {
  elapsed = Number.isFinite(elapsed) ? Math.max(0, Math.floor(elapsed)) : 0;
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(elapsed / 3600);
  return pad(hours) + ':' + pad(Math.floor(elapsed / 60) % 60) + ':' + pad(elapsed % 60);
}
