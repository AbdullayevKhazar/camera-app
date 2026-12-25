import { usePro } from '../purchases/usePro';
import { useCallback, useRef, useState, useEffect, type Ref } from 'react';
import {
  Alert,
  AppState,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewProps,
} from 'react-native';
import { requireNativeView } from 'expo';
import {
  useCameraDevices,
  useMicrophonePermission,
  useCameraDevice,
} from 'react-native-vision-camera';
import * as Haptics from 'expo-haptics';
import * as Picker from 'expo-document-picker';
import { Shutter } from '@/components/controls/Shutter';
import { Action } from '@/components/ui/Action';
import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { usePhotoCapture } from '@/features/capture/usePhotoCapture';
import { colors } from '@/theme/tokens';
import { openSettings } from './openSettings';
import { looks } from '../filters/looks';
import { Dial } from '@/components/controls/Dial';

type Engine = {
  adjust(key: string, value: number): Promise<void>;
  record(): Promise<void>;
  mode(value: string): Promise<void>;
  snap(): Promise<void>;
  look(name: string): Promise<void>;
};
type Status = {
  mode?: string;
  modes?: string[];
  limits?: Record<string, [number, number, number]>;
  formats?: string[];
  torch?: boolean;
  flash?: boolean;
  recording?: boolean;
  ready?: boolean;
  error?: string;
  file?: string;
  original?: string;
};
const Thumbnail = requireNativeView<ViewProps & { look: string }>('FrameThumbnail');
const Preview = requireNativeView<
  ViewProps & {
    ref: Ref<Engine>;
    cameraID: string;
    running: boolean;
    settings: Record<string, number>;
    onStatus: (e: { nativeEvent: Status }) => void;
  }
>('FrameEngine');
export function CameraScreen() {
  const { panel, pro } = usePro();
  const ref = useRef<Engine>(null);
  const microphone = useMicrophonePermission();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState('SDR');
  const direct = mode !== 'SDR';
  const setVideoMode = useCallback((key: string) => {
    setBusy(true);
    ref.current?.mode(key).catch(() => {
      setBusy(false);
      Alert.alert('Unavailable format');
    });
  }, []);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const interval = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(interval);
  }, [recording]);
  async function record() {
    if (!ref.current || busy) return;
    try {
      if (!recording && !microphone.hasPermission) {
        if (!microphone.canRequestPermission) {
          await openSettings();
          return;
        }
        if (!(await microphone.requestPermission())) return;
        // The permission dialog may have suspended the capture session.
        if (AppState.currentState !== 'active') return;
      }
      setBusy(true);
      await ref.current.record();
    } catch {
      setBusy(false);
      Alert.alert('Video unavailable');
    }
  }
  const [caps, setCaps] = useState<Status>({});
  const [effects, setEffects] = useState<Record<string, number>>({});
  const [filmTool, setFilmTool] = useState('');
  const [tool, setTool] = useState('');
  const [flash, setFlash] = useState(false);
  const [torch, setTorch] = useState(false);
  const range = caps.limits?.[tool];
  const adjust = useCallback(
    async (key: string, value: number) => {
      try {
        await ref.current?.adjust(key, value);
        if (key === 'Torch') setTorch(!!value);
      } catch {
        Alert.alert('Control unavailable');
      }
    },
    [setTorch],
  );
  const back = useCameraDevice('back'),
    front = useCameraDevice('front');
  const [flipped, flip] = useState(false);
  const [lens, setLens] = useState('');
  const selected = flipped ? (front ?? back) : (back ?? front);
  const lenses = useCameraDevices().filter(
    (d) =>
      d.position === selected?.position &&
      ['wide-angle', 'ultra-wide-angle', 'telephoto'].includes(d.type),
  );
  const device = lenses.find((d) => d.id === lens) ?? selected;
  const [keep, setKeep] = useState(false);
  const [section, setSection] = useState('Looks');

  const [active, setActive] = useState(AppState.currentState === 'active');
  const [ready, setReady] = useState(false);

  const [failure, fail] = useState('');
  const [revision, retry] = useState(0);
  const [name, setName] = useState('');
  const [mix, setMix] = useState(1);
  const [compare, setCompare] = useState(false);
  const [opacity] = useState(() => new Animated.Value(1));
  const capture = usePhotoCapture();
  const locked = recording || busy || capture.busy || !!capture.pending;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  const select = useCallback(async (value: string) => {
    if (!ref.current) return;
    try {
      await ref.current.look(value);
      setName(value);
      void Haptics.selectionAsync();
    } catch {
      Alert.alert('Cannot load look', 'Choose a 17, 33 or 65 point RGB .cube file.');
    }
  }, []);
  async function importLook() {
    try {
      const file = await Picker.getDocumentAsync({ copyToCacheDirectory: true });
      if (!file.canceled && file.assets[0]) await select(file.assets[0].uri);
    } catch {
      Alert.alert('Import failed');
    }
  }
  function status(s: Status) {
    if (s.mode) {
      setMode(s.mode);
      setBusy(false);
    }
    if (s.recording) {
      setElapsed(0);
      setRecording(true);
      setBusy(false);
    }
    if (s.error || s.file) setRecording(false);
    if (s.ready) {
      setReady(true);
      setCaps(s);
      setTool('');
    }
    if (s.error) {
      setBusy(false);
      if (!ready) fail(s.error);
      else Alert.alert(s.error);
    }
    if (s.file) {
      setBusy(false);
      void capture.save(s.file, s.original);
    }
  }
  async function shoot() {
    if (!ref.current || locked) return;
    setBusy(true);
    opacity.setValue(0.35);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    try {
      await ref.current.snap();
    } catch {
      setBusy(false);
      Alert.alert('Capture failed');
    }
  }
  return (
    <Screen>
      <Modal visible={!!capture.pending} animationType="slide">
        <Screen>
          <ScrollView contentContainerStyle={styles.message}>
            <AppText variant="body">
              Media not saved. Allow adding photos and check storage.
            </AppText>
            <Action label="Settings" onPress={openSettings} />
            <Action
              label="Retry save"
              disabled={capture.busy}
              onPress={() => void capture.save()}
            />
            <Action label="Discard" disabled={capture.busy} onPress={capture.discard} />
          </ScrollView>
        </Screen>
      </Modal>
      <Animated.View style={{ flex: 1, opacity }}>
        {device && (
          <Preview
            ref={ref}
            key={revision}
            style={StyleSheet.absoluteFill}
            cameraID={device.id}
            running={active && !capture.pending}
            settings={{
              ...(pro ? effects : {}),
              flash: Number(flash),
              keep: Number(keep),
              mix: pro || looks.slice(0, 2).includes(name) ? mix : 0,
              compare: Number(compare),
            }}
            onStatus={(e) => status(e.nativeEvent)}
          />
        )}
        {(!device || failure !== '') && (
          <View style={styles.message}>
            <AppText variant="body">{failure || 'Finding camera…'}</AppText>
            {failure !== '' && (
              <Action
                label="Retry"
                onPress={() => {
                  retry(revision + 1);
                  fail('');
                  setName('');
                }}
              />
            )}
          </View>
        )}
        {recording && (
          <AppText variant="action" style={styles.toast} tone="accent">
            REC {String(Math.floor(elapsed / 60)).padStart(2, '0')}:
            {String(elapsed % 60).padStart(2, '0')}
          </AppText>
        )}
        {capture.saved && (
          <AppText variant="action" style={styles.toast}>
            Saved to Photos
          </AppText>
        )}
      </Animated.View>
      {direct && (
        <View style={styles.row}>
          <AppText variant="action">{mode} video</AppText>
          {!locked && <Action label="Back to SDR" onPress={() => setVideoMode('SDR')} />}
        </View>
      )}
      {!direct && !locked && (
        <View style={[styles.row, { flexWrap: 'wrap', gap: 6, paddingHorizontal: 8 }]}>
          {['Looks', 'Camera', ...(pro ? ['Film'] : [])].map((k) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              style={styles.item}
              onPress={() => {
                setSection(k);
                void Haptics.selectionAsync();
              }}
            >
              <AppText variant="action" tone={section === k ? 'accent' : 'secondary'}>
                {k}
              </AppText>
            </Pressable>
          ))}
          {panel}
        </View>
      )}
      {!direct && !locked && (
        <ScrollView
          style={{ maxHeight: '28%', flexGrow: 0 }}
          contentContainerStyle={{ gap: 8, paddingVertical: 8 }}
        >
          {section === 'Looks' && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.row}
            >
              {['', ...(pro ? looks : looks.slice(0, 2))].map((x) => (
                <Pressable
                  key={x}
                  disabled={locked}
                  accessibilityRole="button"
                  accessibilityState={{ selected: x === name }}
                  style={[styles.item, { alignItems: 'center', gap: 6 }]}
                  onPress={() => void select(x)}
                >
                  <Thumbnail
                    look={x}
                    pointerEvents="none"
                    style={{
                      height: 52,
                      width: 76,
                      borderRadius: 9,
                      overflow: 'hidden',
                      borderWidth: x === name ? 2 : 0,
                      borderColor: colors.accent,
                    }}
                  />
                  <AppText variant="action" tone={x === name ? 'accent' : 'secondary'}>
                    {x || 'Original'}
                  </AppText>
                </Pressable>
              ))}
              {pro && (
                <Action
                  label={name.startsWith('file:') ? 'Imported · Replace' : 'Import'}
                  onPress={importLook}
                  disabled={locked}
                />
              )}
            </ScrollView>
          )}
          {section === 'Looks' && name !== '' && (
            <Dial label="Intensity" value={mix} min={0} max={1} change={setMix} />
          )}
          {section === 'Camera' && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.row}
            >
              {pro &&
                caps.modes?.map((k) => (
                  <Action key={k} label={k + ' video'} onPress={() => setVideoMode(k)} />
                ))}
              {lenses.length > 1 &&
                lenses.map((d) => (
                  <Action
                    key={d.id}
                    label={d.type}
                    disabled={d.id === device?.id}
                    onPress={() => {
                      setReady(false);
                      setTorch(false);
                      setFlash(false);
                      setLens(d.id);
                    }}
                  />
                ))}
              <Action
                label={keep ? 'Keep original on' : 'Keep original'}
                onPress={() => setKeep(!keep)}
              />
              {caps.flash && (
                <Action label={flash ? 'Flash on' : 'Flash off'} onPress={() => setFlash(!flash)} />
              )}
              {caps.torch && (
                <Action
                  label={torch ? 'Torch on' : 'Torch off'}
                  onPress={() => void adjust('Torch', Number(!torch))}
                />
              )}
              <Action label="Auto" onPress={() => void adjust('Auto', 0)} />
              {pro &&
                Object.keys(caps.limits ?? {}).map((k) => (
                  <Action key={k} label={k} onPress={() => setTool(k)} />
                ))}
              {pro &&
                caps.formats?.map((k) => (
                  <Action key={k} label={k} onPress={() => void adjust(k, 0)} />
                ))}
            </ScrollView>
          )}
          {section === 'Film' && pro && !locked && (
            <ScrollView
              horizontal
              contentContainerStyle={styles.row}
              showsHorizontalScrollIndicator={false}
            >
              {[
                'Grain',
                'Halation',
                'Bloom',
                'Vignette',
                'Roll-off',
                'Shadows',
                'Temperature',
                'Contrast',
                'Saturation',
                'Fade',
              ].map((k) => (
                <Action key={k} label={k} onPress={() => setFilmTool(k === filmTool ? '' : k)} />
              ))}
              <Action
                label="Reset film"
                onPress={() => {
                  setFilmTool('');
                  setEffects({});
                }}
              />
            </ScrollView>
          )}
          {section === 'Film' && pro && filmTool && !locked && (
            <Dial
              label={filmTool}
              value={effects[filmTool] ?? 0}
              min={['Shadows', 'Temperature', 'Contrast', 'Saturation'].includes(filmTool) ? -1 : 0}
              max={1}
              change={(v) => setEffects({ ...effects, [filmTool]: v })}
            />
          )}
          {section === 'Camera' && pro && range && !locked && range[1] > range[0] && (
            <Dial
              label={tool}
              min={range[0]}
              max={range[1]}
              value={range[2]}
              change={(v) => {
                setCaps({ ...caps, limits: { ...caps.limits, [tool]: [range[0], range[1], v] } });
                void adjust(tool, v);
              }}
            />
          )}
        </ScrollView>
      )}
      <View
        style={[styles.row, { flexWrap: 'wrap', paddingBottom: 8, gap: 6, paddingHorizontal: 6 }]}
      >
        {!direct && (
          <Pressable
            accessibilityRole="button"
            disabled={locked}
            style={styles.item}
            onPressIn={() => setCompare(true)}
            onPressOut={() => setCompare(false)}
          >
            <AppText variant="body">Before</AppText>
          </Pressable>
        )}
        <Action
          label={recording ? 'Stop' : 'Video'}
          onPress={record}
          disabled={busy || !active || !ready || capture.busy || compare}
        />
        {!direct && (
          <Shutter
            disabled={!ready || !active || locked || compare}
            busy={busy || capture.busy}
            onPress={shoot}
          />
        )}
        {!direct && front && back ? (
          <Action
            label="Flip"
            disabled={locked || !ready}
            onPress={() => {
              setReady(false);
              setLens('');
              setFlash(false);
              setTorch(false);
              flip(!flipped);
              void Haptics.selectionAsync();
            }}
          />
        ) : (
          <View style={{ width: 60 }} />
        )}
      </View>
    </Screen>
  );
}
const styles = StyleSheet.create({
  message: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: 12,
    paddingHorizontal: 16,
  },
  item: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  toast: { alignSelf: 'center', backgroundColor: colors.background, padding: 12, borderRadius: 20 },
});
