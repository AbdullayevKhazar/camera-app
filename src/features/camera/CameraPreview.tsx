import { memo, useMemo, useSyncExternalStore, type Ref } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
import { requireNativeView } from 'expo';
import type { Capabilities } from './CameraTools';
import type { CaptureStatus } from './recordingUI';
import type { ControlSnapshot, FocusSnapshot } from './focus/nativeFocus';
import type { CameraValues } from './cameraValues';
import type { LookEngine } from '../filters/reel';
import type { ZoomEngine, ZoomSnapshot } from './zoom/zoom';

export type Engine = LookEngine &
  ZoomEngine & {
    adjust(cameraID: string, generation: string, key: string, value: number): Promise<boolean>;
    focusLock(cameraID: string, generation: string, epoch: string, lock: boolean): Promise<void>;
    startRecording(id: number, mix: number): Promise<void>;
    stopRecording(id: number): Promise<void>;
    mode(value: string): Promise<void>;
    snap(mix: number): Promise<void>;
  };
export type Status = Capabilities &
  CaptureStatus & {
    configured?: boolean;
    selectedFormat?: string;
    cameraID?: string;
    generation?: string;
    controls?: ControlSnapshot;
    focus?: FocusSnapshot;
    sessionError?: string;
    original?: string;
  };
const NativePreview = requireNativeView<
  ViewProps & {
    ref: Ref<Engine>;
    cameraID: string;
    running: boolean;
    settings: Record<string, number>;
    onStatus: (e: { nativeEvent: Status }) => void;
    onZoom: (e: { nativeEvent: ZoomSnapshot }) => void;
  }
>('FrameEngine');

type PreviewProps = {
  engine: Ref<Engine>;
  cameraID: string;
  running: boolean;
  values: CameraValues;
  pro: boolean;
  proUntil: number;
  flash: boolean;
  keep: boolean;
  compare: boolean;
  onStatus: (event: { nativeEvent: Status }) => void;
  onZoom: (event: { nativeEvent: ZoomSnapshot }) => void;
};

export const CameraPreview = memo(function CameraPreview({
  engine,
  cameraID,
  running,
  values,
  pro,
  proUntil,
  flash,
  keep,
  compare,
  onStatus,
  onZoom,
}: PreviewProps) {
  const effects = useSyncExternalStore(values.subscribe, values.effects);
  const mix = useSyncExternalStore(values.subscribe, values.mix);
  const settings = useMemo(
    () => ({
      ...(pro ? effects : {}),
      proUntil,
      flash: Number(flash),
      keep: Number(keep),
      mix,
      compare: Number(compare),
    }),
    [pro, proUntil, effects, flash, keep, mix, compare],
  );
  return (
    <NativePreview
      ref={engine}
      style={StyleSheet.absoluteFill}
      cameraID={cameraID}
      running={running}
      settings={settings}
      onStatus={onStatus}
      onZoom={onZoom}
    />
  );
});
