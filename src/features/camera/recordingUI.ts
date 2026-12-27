// These replace the screen's busy and recording booleans. The timestamp exists
// only after the native start event. Command promises confirm acceptance.
export type Command = 'mode' | 'photo' | 'permission' | 'start' | 'stop' | 'finish';
export type CaptureActivity = { command?: Command; startedAt?: number; recordingID?: number };
export type SessionState =
  | 'idle'
  | 'configuring'
  | 'starting'
  | 'running'
  | 'interrupted'
  | 'recovering'
  | 'stopping'
  | 'failed';

export function sessionStatus(sessionState: SessionState, error?: string) {
  return {
    ready: sessionState === 'running',
    failure: sessionState === 'failed' ? error || 'Camera unavailable' : '',
  };
}

export type CaptureStatus = {
  recordingID?: number;
  recording?: boolean;
  finishing?: boolean;
  rejected?: 'start' | 'stop';
  activeTake?: boolean;
  reason?: string;
  file?: string;
  error?: string;
  mode?: string;
  sessionState?: SessionState;
};

export function nativeActivity(
  current: CaptureActivity,
  event: CaptureStatus,
  now: number,
): CaptureActivity {
  if (event.recordingID !== undefined) {
    if (current.recordingID !== event.recordingID) return current;
    if (event.recording === false) return {};
    if (event.finishing) return { command: 'finish', recordingID: event.recordingID };
    if (event.rejected && !event.activeTake) return {};
    if (event.recording && current.command === 'start')
      return { startedAt: now, recordingID: event.recordingID };
    return current;
  }
  if (current.command === 'photo' && (event.file || event.error)) return {};
  if (
    current.command === 'mode' &&
    (event.mode || event.error || event.sessionState === 'failed' || event.sessionState === 'idle')
  )
    return {};
  return current;
}

export function suspendedActivity(current: CaptureActivity): CaptureActivity {
  // Losing foreground ends the take in Session.swift. Await its
  // terminal event instead of restarting on foreground entry.
  if (current.recordingID !== undefined)
    return { command: 'finish', recordingID: current.recordingID };
  return current;
}

export type RecordingReadout =
  | { kind: 'recording'; startedAt: number }
  | { kind: 'starting' | 'stopping' | 'finishing' | 'saving' };

export function recordingReadout(
  { command, startedAt }: CaptureActivity,
  video: boolean,
  saving: boolean,
): RecordingReadout | undefined {
  if (command === 'stop') return { kind: 'stopping' };
  if (command === 'finish') return { kind: 'finishing' };
  if (startedAt !== undefined) return { kind: 'recording', startedAt };
  if (command === 'start') return { kind: 'starting' };
  if (video && saving) return { kind: 'saving' };
}

export function hideCameraControls(status?: RecordingReadout) {
  return (
    status?.kind === 'recording' || status?.kind === 'stopping' || status?.kind === 'finishing'
  );
}

export function elapsedSeconds(start: number, now: number) {
  return Math.max(0, Math.floor((now - start) / 1000));
}

// Schedule against the original boundary. Late callbacks skip missed seconds.
export function recordingClock(
  start: number,
  display: (seconds: number) => void,
  now = () => performance.now(),
) {
  let previous = -1;
  let timer: ReturnType<typeof setTimeout>;
  let disposed = false;
  function tick() {
    if (disposed) return;
    const time = now();
    const seconds = elapsedSeconds(start, time);
    if (previous !== seconds) {
      previous = seconds;
      display(seconds);
    }
    timer = setTimeout(tick, Math.max(1, Math.ceil(start + (seconds + 1) * 1000 - time)));
  }
  tick();
  return () => {
    disposed = true;
    clearTimeout(timer);
  };
}

export function recordingCopy(locale: string) {
  const az = locale.split('-')[0] === 'az';
  return az
    ? {
        starting: 'Başlayır…',
        stopping: 'Dayanır…',
        finishing: 'Tamamlanır…',
        saving: 'Saxlanılır…',
        saved: 'Fotolarda saxlanıldı',
        recording: 'Video çəkilir',
        dismiss: 'Bağla',
        microphone: 'Mikrofon əlçatan deyil. Ayarlarda girişi yoxlayın.',
        storage: 'Yaddaşda yer azdır. Yer boşaldın və yenidən cəhd edin.',
        interrupted: 'Çəkiliş kəsildi. Hazır olduqda yeni çəkilişə başlayın.',
        failure: 'Video çəkilişi alınmadı. Formatı yoxlayıb yenidən cəhd edin.',
        stopFailure: 'Çəkilişi dayandırmaq alınmadı. Dayandırma düyməsinə yenidən toxunun.',
        audioFormat: 'Bu formatda səslə video çəkmək mümkün olmadı. Mikrofonu və formatı yoxlayın.',
        permission: 'Fotolara girişə icazə verin və yenidən cəhd edin.',
        saveError: 'Saxlamaq alınmadı. Boş yeri yoxlayıb yenidən cəhd edin.',
        retry: 'Yenidən saxla',
        discard: 'Sil',
        settings: 'Ayarlar',
        unsaved: 'Media saxlanılmadı',
      }
    : {
        starting: 'Starting…',
        stopping: 'Stopping…',
        finishing: 'Finishing…',
        saving: 'Saving…',
        saved: 'Saved to Photos',
        recording: 'Recording',
        dismiss: 'Dismiss',
        microphone: 'Microphone unavailable. Check access in Settings.',
        storage: 'Low storage. Free up space before recording again.',
        interrupted: 'Recording interrupted. Start a new take when ready.',
        failure: 'Couldn’t record video. Check the format and try again.',
        stopFailure: 'Couldn’t stop recording. Tap Stop again.',
        audioFormat: 'Couldn’t record with audio. Check the microphone and video format.',
        permission: 'Allow access to add media to Photos, then retry.',
        saveError: 'Check available storage and retry the save.',
        retry: 'Retry save',
        discard: 'Discard',
        settings: 'Settings',
        unsaved: 'Media not saved',
      };
}
export const copy = recordingCopy(new Intl.NumberFormat().resolvedOptions().locale);

export function recordingWarning(error: string) {
  if (error === 'Cannot record this format with audio') return copy.audioFormat;
  if (error === 'Recording unavailable') return copy.failure;
  if (
    /disk (?:is )?full|(?:low|insufficient|not enough|out of|no) (?:available |free )?(?:storage|disk )?space|low storage/i.test(
      error,
    )
  )
    return copy.storage;
  if (/^(?:microphone (?:access )?unavailable|audio unavailable)$/i.test(error))
    return copy.microphone;
  if (/^(recording|audio|audio capture) interrupted$/i.test(error)) return copy.interrupted;
  return error;
}
