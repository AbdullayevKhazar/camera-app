import { usePro } from '../purchases/usePro';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
} from 'react';
import { AccessibilityInfo, Alert, AppState, Animated, StyleSheet, View } from 'react-native';
import { CameraPreview, type Engine, type Status } from './CameraPreview';
import { createCameraValues } from './cameraValues';
import {
  useCameraDevices,
  useMicrophonePermission,
  useCameraDevice,
  type CameraDevice,
} from 'react-native-vision-camera';
import * as Haptics from 'expo-haptics';
import { CameraShutterButton } from '@/components/controls/CameraShutterButton';
import { Action } from '@/components/ui/Action';
import { AppText } from '@/components/ui/AppText';
import { usePhotoCapture } from '@/features/capture/usePhotoCapture';
import { spacing } from '@/theme';
import { SaveRecovery } from './SaveRecovery';
import {
  copy,
  nativeActivity,
  recordingReadout,
  recordingWarning,
  sessionStatus,
  suspendedActivity,
  type CaptureActivity,
} from './recordingUI';
import type { Notice } from './RecordingIndicator';
import { haptics } from '@/utilities/haptics';
import { CameraZoomControl } from './zoom/CameraZoomControl';
import { createZoomBridge } from './zoom/zoom';
import { useCameraFocus } from './focus/useCameraFocus';
import { createFocusBridge, type FocusSnapshot } from './focus/nativeFocus';
import { GlassIconButton, GlassToggleButton } from '@/components/glass/GlassButtons';
import { GlassCapsule } from '@/components/glass/GlassSurfaces';
import { GlassSegmentedControl } from '@/components/glass/GlassSegmentedControl';
import { useMotionPreference } from '@/components/glass/useGlassCapabilities';
import { CameraLayout, CameraToolPanel } from './CameraLayout';
import { GalleryShortcut } from './GalleryShortcut';
import { openSettings } from './openSettings';
import { looks } from '../filters/looks';
import { cameraLooks, canCaptureLook } from '../filters/catalog';
import { createLookRequests } from '../filters/reel';
import { CameraButton } from '@/components/controls/CameraButton';
import { LookReel } from '../filters/LookReel';
import { CameraControls, FilmControls, ToolBar, type Section } from './CameraTools';

// All bundled looks are previewable. Entitlements govern capture separately.
const library = cameraLooks(looks);

export function CameraScreen() {
  const access = usePro();
  const back = useCameraDevice('back');
  const front = useCameraDevice('front');
  const devices = useCameraDevices();
  return <CameraSession {...access} back={back} front={front} devices={devices} />;
}

function CameraSession({
  panel,
  paywall,
  requestPro,
  proUntil,
  pro,
  back,
  front,
  devices,
}: ReturnType<typeof usePro> & {
  back: CameraDevice | undefined;
  front: CameraDevice | undefined;
  devices: CameraDevice[];
}) {
  const ref = useRef<Engine>(null);
  const [values] = useState(createCameraValues);
  const [requests] = useState(createLookRequests);
  const deadline = useRef(proUntil);
  useLayoutEffect(() => {
    deadline.current = proUntil;
  }, [proUntil]);
  const [rollback, setRollback] = useState(0);
  const microphone = useMicrophonePermission();
  const [activity, setActivity] = useState<CaptureActivity>({});
  const lastRecordingID = useRef(0);
  const [{ ready, failure }, setSession] = useState(() => sessionStatus('idle'));
  const busy = activity.command !== undefined;
  const recording = activity.startedAt !== undefined;
  const [notice, setNotice] = useState<Notice>();
  const [toolsOpen, setToolsOpen] = useState(false);
  const dismissNotice = useCallback(() => setNotice(undefined), []);
  const [mode, setMode] = useState('SDR');
  const direct = mode !== 'SDR';
  const setVideoMode = useCallback((key: string) => {
    const engine = ref.current;
    if (!engine || (key !== 'SDR' && deadline.current <= Date.now())) return;
    setActivity({ command: 'mode' });
    engine.mode(key).catch(() => {
      if (ref.current !== engine) return;
      setActivity((current) => (current.command === 'mode' ? {} : current));
      Alert.alert('Unavailable format');
    });
  }, []);
  function authorizeCapture() {
    if (requests.pending()) return false;
    const entry = library.resolve(requests.applied());
    const now = Date.now();
    if (!canCaptureLook(entry, deadline.current, now, direct)) {
      requestPro();
      return false;
    }
    // Wait for the free settings to reach the camera on the expiry boundary.
    return deadline.current === 0 || deadline.current > now;
  }
  async function record() {
    const engine = ref.current;
    if (
      !engine ||
      busy ||
      (!recording && (!ready || AppState.currentState !== 'active' || !authorizeCapture()))
    )
      return;
    setToolsOpen(false);
    setNotice(undefined);
    const id = recording ? activity.recordingID : ++lastRecordingID.current;
    if (id === undefined) return;
    const request: CaptureActivity = {
      recordingID: id,
      command: recording ? 'stop' : 'start',
      startedAt: activity.startedAt,
    };
    try {
      if (!recording && !microphone.hasPermission) {
        setActivity({ command: 'permission' });
        if (!microphone.canRequestPermission) {
          setNotice({ message: copy.microphone });
          await openSettings();
          if (ref.current === engine) setActivity({});
          return;
        }
        const granted = await microphone.requestPermission();
        // The permission dialog may have suspended the capture session.
        if (ref.current !== engine) return;
        if (!granted || AppState.currentState !== 'active' || !authorizeCapture()) {
          setActivity({});
          if (!granted) setNotice({ message: copy.microphone });
          return;
        }
      }
      setActivity(request);
      if (recording) await engine.stopRecording(id);
      else await engine.startRecording(id, values.mix());
    } catch (error) {
      if (ref.current !== engine || id !== lastRecordingID.current) return;
      // Native already finalized this ID or is finishing it. Its status
      // events own the readout. Only transport failures should restore Stop.
      if (recording && (error as { code?: string } | null)?.code === 'RECORD_STOP') return;
      setActivity((current) =>
        current === request ||
        (!recording && (current.recordingID === id || current.command === 'permission'))
          ? activity
          : current,
      );
      setNotice({
        message: recording
          ? copy.stopFailure
          : error instanceof Error
            ? recordingWarning(error.message)
            : copy.failure,
      });
    }
  }
  const [caps, setCaps] = useState<Status>({});

  const [tool, setTool] = useState('');
  const [flash, setFlash] = useState(false);
  const [torch, setTorch] = useState(false);

  const [flipped, flip] = useState(false);
  const [lens, setLens] = useState('');
  const selected = flipped ? (front ?? back) : (back ?? front);
  const position = selected?.position;
  const lenses = useMemo(
    () =>
      devices.filter(
        (d) =>
          d.position === position &&
          ['wide-angle', 'ultra-wide-angle', 'telephoto'].includes(d.type),
      ),
    [devices, position],
  );
  const device = lenses.find((d) => d.id === lens) ?? selected;
  const zoomBridge = useMemo(() => createZoomBridge(device?.id ?? ''), [device?.id]);
  const zoom = useSyncExternalStore(zoomBridge.subscribe, zoomBridge.read);
  const [keep, setKeep] = useState(false);
  const [section, setSection] = useState<Section>('Looks');
  const tab = section === 'Film' && !pro ? 'Looks' : section;
  const reduced = useMotionPreference();
  const [format, setFormat] = useState('');
  const formatRequest = useRef(0);
  const [videoChoice, setVideo] = useState(false);
  const video = direct || videoChoice;
  // Retain the current take's readout until its terminal event. Never revive
  // hidden Pro settings on a later renewal.
  if (!pro) {
    if (tool) setTool('');
    if (section === 'Film') setSection('Looks');
    if (format && activity.recordingID === undefined) setFormat('');
  }
  const [loadingLook, setLoadingLook] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  useEffect(() => {
    if (!loadingLook) return;
    const timer = setTimeout(() => setShowProgress(true), 180);
    return () => clearTimeout(timer);
  }, [loadingLook]);
  const filmEnabled = useSyncExternalStore(values.subscribe, values.hasEffects);
  const hasEffects = pro && filmEnabled;

  const [active, setActive] = useState(AppState.currentState === 'active');
  const [revision, retry] = useState(0);
  useLayoutEffect(() => zoomBridge.attach(ref.current), [zoomBridge, revision]);
  const [name, setName] = useState('');
  const selectedLook = library.resolve(name);
  const selectedName = selectedLook ? name : '';
  const [compare, setCompare] = useState(false);
  const [opacity] = useState(() => new Animated.Value(1));
  const capture = usePhotoCapture();
  const { save } = capture;
  useEffect(() => {
    if (capture.saved && capture.lastSaved?.endsWith('.mov'))
      AccessibilityInfo.announceForAccessibility(copy.saved);
  }, [capture.saved, capture.lastSaved]);
  const readout = useMemo(
    () => recordingReadout(activity, video, capture.busy),
    [activity, video, capture.busy],
  );
  const locked = recording || busy || capture.busy || !!capture.pending;
  const controlsDisabled = !active || !ready || locked;
  const controlsVersion = useRef(0);
  const cameraID = device?.id;
  const focusBridge = useMemo(() => createFocusBridge(cameraID ?? ''), [cameraID]);
  const requestLock = useCallback(
    (snapshot: FocusSnapshot, lock: boolean) => {
      const engine = ref.current;
      if (!engine || !focusBridge.accepts(snapshot)) return;
      void engine
        .focusLock(snapshot.cameraID, snapshot.generation, snapshot.epoch, lock)
        .catch(() => {
          if (ref.current === engine && focusBridge.accepts(snapshot))
            Alert.alert('Control unavailable');
        });
    },
    [focusBridge],
  );
  useLayoutEffect(() => {
    focusBridge.reset();
    values.resetManual();
    values.clearCustomExposure();
  }, [focusBridge, revision, values]);
  useLayoutEffect(
    () => () => {
      controlsVersion.current++;
      formatRequest.current++;
    },
    [device?.id, revision, active],
  );
  const adjust = useCallback(
    async (key: string, value: number) => {
      const engine = ref.current;
      const version = controlsVersion.current;
      const token = focusBridge.generation();
      if (key !== 'Auto' && key !== 'Torch' && deadline.current <= Date.now()) return false;
      if (!engine || !cameraID || !token || (key === 'EV' && values.customExposure())) return false;
      const current = () => version === controlsVersion.current && ref.current === engine;
      try {
        const applied = await engine.adjust(cameraID, token, key, value);
        return current() && applied;
      } catch {
        if (current() && (focusBridge.generation() === token || key.includes(' · ')))
          Alert.alert('Control unavailable');
        return false;
      }
    },
    [values, cameraID, focusBridge],
  );

  const selectFormat = useCallback(
    async (key: string) => {
      const version = ++formatRequest.current;
      const ok = await adjust(key, 0);
      if (ok && version === formatRequest.current) setFormat(key);
    },
    [adjust],
  );

  useEffect(
    () => () => {
      requests.cancel();
      opacity.stopAnimation();
    },
    [opacity, requests],
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        setCompare(false);
        setActivity(suspendedActivity);
      }
      setActive(s === 'active');
    });
    return () => sub.remove();
  }, []);
  const select = useCallback(
    async (value: string) => {
      const engine = ref.current;
      const entry = library.resolve(value);
      if (!engine || !entry) return;
      setLoadingLook(true);
      haptics.selection();
      const result = await requests.select(engine, value, entry.resource);
      if (!result || ref.current !== engine) return;
      setLoadingLook(false);
      setShowProgress(false);
      if (result.applied !== undefined && library.resolve(result.applied)) {
        setName(result.applied);
      }
      if (result.failed) {
        setRollback((n) => n + 1);
        Alert.alert(
          'Cannot load look',
          'This look is unavailable. Try again or choose another look.',
        );
      }
    },
    [requests],
  );
  useLayoutEffect(() => {
    if (pro) return;
    controlsVersion.current++;
    formatRequest.current++;
    values.resetFilm();
    values.resetManual();
    values.clearCustomExposure();
  }, [pro, values]);
  const status = useCallback(
    ({ nativeEvent: s }: { nativeEvent: Status }) => {
      if (s.focus) {
        focusBridge.receive(s.focus);
        return;
      }
      if (s.controls) {
        if (!focusBridge.accepts(s.controls)) return;
        const { applied, custom, bias, torch } = s.controls;
        values.reconcile(applied, custom);
        setTorch(torch);
        if (bias.length === 3)
          setCaps((previous) => {
            const ev = previous.limits?.EV;
            if (ev && ev[0] === bias[0] && ev[1] === bias[1]) return previous;
            return { ...previous, limits: { ...previous.limits, EV: [...bias] } };
          });
        return;
      }
      const received = performance.now();
      setActivity((current) => nativeActivity(current, s, received));
      if (s.mode) {
        setMode(s.mode);
      }
      if (s.sessionState) {
        if (s.sessionState === 'running') focusBridge.reset(s.cameraID, s.generation);
        else focusBridge.reset();
        setSession(sessionStatus(s.sessionState, s.sessionError));
      }
      if (s.configured) {
        setCaps(s);
        // A deferred downgrade can finish after access has already renewed.
        if (s.selectedFormat !== undefined) setFormat(s.selectedFormat);
        setTool('');
      }
      if (s.error && (s.recordingID === undefined || s.recordingID === lastRecordingID.current)) {
        if (video) setNotice({ message: recordingWarning(s.error) });
        else Alert.alert(s.error);
      }
      if (s.file) {
        void save(s.file, s.original);
      }
    },
    [save, values, focusBridge, video],
  );
  async function shoot() {
    const engine = ref.current;
    if (!engine || !ready || locked || !authorizeCapture()) return;
    setActivity({ command: 'photo' });
    opacity.setValue(reduced ? 1 : 0.35);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    try {
      await engine.snap(values.mix());
    } catch {
      if (ref.current !== engine) return;
      setActivity((current) => (current.command === 'photo' ? {} : current));
      Alert.alert('Capture failed');
    }
  }
  const panelOpen = toolsOpen && !direct && !recording && ready;
  const showTools = ready && !direct;
  const blocked = controlsDisabled || compare;
  const recordingZoom =
    recording && !busy && active && ready && !direct && !!zoom?.capabilities.duringRecording;
  const panelDisabled = blocked || !panelOpen;
  const focus = useCameraFocus(
    focusBridge,
    requestLock,
    caps,
    active &&
      ready &&
      !direct &&
      !busy &&
      !compare &&
      !capture.busy &&
      !capture.pending &&
      !failure,
    video,
    recording,
    pro,
    values,
    adjust,
  );
  const dismissTools = useCallback(() => setToolsOpen(false), []);
  const toggleSettings = useCallback(() => {
    if (!panelOpen) setSection('Camera');
    setToolsOpen(!panelOpen);
  }, [panelOpen]);
  const onTorch = useCallback(
    (next: boolean) => {
      void adjust('Torch', Number(next));
    },
    [adjust],
  );
  const chooseLens = useCallback(
    (id: string) => {
      if (blocked || id === device?.id) return;
      setFormat('');
      setSession(sessionStatus('idle'));
      setTorch(false);
      setFlash(false);
      setLens(id);
      haptics.selection();
    },
    [blocked, device?.id],
  );
  const physical = useMemo(
    () => ({ lenses, selected: device?.id, disabled: blocked, choose: chooseLens }),
    [lenses, device?.id, blocked, chooseLens],
  );
  const toolbar = (
    <ToolBar
      section={tab}
      pro={pro}
      switchTo={setSection}
      action={
        tab === 'Camera' ? (
          <CameraButton
            label="Reset to automatic"
            title="Auto"
            onPress={() => void adjust('Auto', 0)}
          />
        ) : tab === 'Film' ? (
          <CameraButton
            icon="arrow.counterclockwise"
            label="Reset film effects"
            disabled={!hasEffects}
            onPress={values.resetFilm}
          />
        ) : pro ? null : (
          panel
        )
      }
    />
  );
  return (
    <>
      {paywall}
      <SaveRecovery
        reason={capture.pending?.reason}
        busy={capture.busy}
        settings={openSettings}
        retry={capture.retry}
        discard={capture.discard}
      />
      <CameraLayout
        focus={focus}
        recordingZoom={recordingZoom}
        preview={
          <>
            <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
              {device && (
                <CameraPreview
                  key={revision}
                  engine={ref}
                  cameraID={device.id}
                  running={active && !capture.pending}
                  values={values}
                  pro={pro}
                  proUntil={proUntil}
                  flash={flash}
                  keep={keep}
                  compare={compare}
                  onStatus={status}
                  onZoom={zoomBridge.receive}
                />
              )}
            </Animated.View>
            {(!device || failure !== '') && (
              <View style={styles.message}>
                <AppText variant="body">{failure || 'Finding camera…'}</AppText>
                {failure !== '' && (
                  <Action
                    label="Retry"
                    disabled={activity.recordingID !== undefined || activity.command === 'photo'}
                    onPress={() => {
                      requests.cancel();
                      setLoadingLook(false);
                      setShowProgress(false);
                      setFormat('');
                      retry(revision + 1);
                      setActivity({});
                      setMode('SDR');
                      setTorch(false);
                      setCaps({});
                      setName('');
                      setSession(sessionStatus('idle'));
                    }}
                  />
                )}
              </View>
            )}
          </>
        }
        topControls={{
          ready,
          readout,
          notice: active && !capture.pending ? notice : undefined,
          dismissNotice,
          flash,
          torch,
          video,
          mode,
          caps,
          pro,
          format,
          values,
          compare,
          disabled: blocked,
          loading: showProgress,
          saved: capture.saved,
          look: selectedLook?.title ?? '',
          onFlash: setFlash,
          onTorch,
          toggleSettings,
          selectFormat,
          setVideoMode,
        }}
        looks={
          showTools && (
            <GlassToggleButton
              symbol="camera.filters"
              accessibilityLabel="Looks and filters"
              selected={panelOpen && tab === 'Looks'}
              disabled={blocked}
              onValueChange={(open) => {
                setSection('Looks');
                setToolsOpen(open);
              }}
            />
          )
        }
        compare={
          showTools &&
          !!(selectedName || hasEffects) && (
            <CompareControl selected={compare} disabled={controlsDisabled} change={setCompare} />
          )
        }
        lenses={
          showTools &&
          (zoom ? (
            <CameraZoomControl
              source={zoom}
              physical={physical}
              recording={recording}
              disabled={recording ? !recordingZoom : blocked}
            />
          ) : (
            <CameraZoomControl {...physical} />
          ))
        }
        mode={
          direct ? (
            <GlassCapsule>
              <CameraButton
                icon="chevron.left"
                label="Return to SDR camera"
                title="Back to SDR"
                disabled={blocked}
                onPress={() => {
                  if (!blocked) setVideoMode('SDR');
                }}
              />
            </GlassCapsule>
          ) : (
            <View
              pointerEvents={blocked ? 'box-only' : 'auto'}
              accessibilityElementsHidden={blocked}
            >
              <GlassSegmentedControl
                options={modes}
                value={video ? 'video' : 'photo'}
                accessibilityLabel="Capture mode"
                onValueChange={(next) => {
                  if (blocked) return;
                  setVideo(next === 'video');
                  void Haptics.selectionAsync();
                }}
              />
            </View>
          )
        }
        gallery={
          <GalleryShortcut
            uri={capture.thumbnail}
            lastSaved={capture.lastSaved}
            disabled={locked || compare}
          />
        }
        shutter={
          <CameraShutterButton
            video={video}
            recording={recording}
            reduced={reduced}
            busy={busy || (!recording && (capture.busy || showProgress))}
            disabled={
              !active || (!recording && (!ready || compare || loadingLook || !!capture.pending))
            }
            onPress={recording || video ? record : shoot}
          />
        }
        flip={
          !direct &&
          front &&
          back && (
            <GlassIconButton
              accessibilityLabel={flipped ? 'Switch to rear camera' : 'Switch to front camera'}
              symbol="arrow.triangle.2.circlepath.camera"
              disabled={blocked}
              onPress={() => {
                setFormat('');
                setSession(sessionStatus('idle'));
                setLens('');
                setFlash(false);
                setTorch(false);
                flip(!flipped);
                void Haptics.selectionAsync();
              }}
            />
          )
        }
        panelOpen={panelOpen}
        panelDisabled={blocked}
        dismiss={dismissTools}
      >
        {tab === 'Looks' ? (
          <LookReel
            name={selectedName}
            library={library}
            rollback={rollback}
            loading={loadingLook}
            pro={pro}
            values={values}
            reduced={reduced}
            disabled={panelDisabled}
            onSelect={select}
          >
            {toolbar}
          </LookReel>
        ) : (
          <CameraToolPanel>
            {toolbar}
            {tab === 'Film' ? (
              <FilmControls values={values} disabled={panelDisabled} />
            ) : (
              <CameraControls
                key={device?.id}
                caps={caps}
                pro={pro}
                panel={panel}
                setVideoMode={setVideoMode}
                format={format}
                selectFormat={selectFormat}
                keep={keep}
                toggleKeep={() => setKeep(!keep)}
                torch={torch}
                adjust={adjust}
                tool={tool}
                choose={setTool}
                values={values}
                disabled={panelDisabled}
              />
            )}
          </CameraToolPanel>
        )}
      </CameraLayout>
    </>
  );
}
const modes = [
  { value: 'photo', label: 'PHOTO' },
  { value: 'video', label: 'VIDEO' },
];
// Rotation can move the control to another row before Pressable releases it.
function CompareControl({
  selected,
  disabled,
  change,
}: {
  selected: boolean;
  disabled: boolean;
  change: (value: boolean) => void;
}) {
  useEffect(() => () => change(false), [change]);
  return (
    <GlassCapsule style={styles.iconCapsule}>
      <CameraButton
        icon="circle.lefthalf.filled"
        label="Hold to compare with original"
        selected={selected}
        disabled={disabled}
        onPressIn={() => change(true)}
        onPressOut={() => change(false)}
      />
    </GlassCapsule>
  );
}

const styles = StyleSheet.create({
  iconCapsule: { paddingHorizontal: 0 },
  message: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing[24],
    gap: spacing[16],
  },
});
