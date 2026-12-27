import type { CameraValues } from './cameraValues';
import { memo, useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { AppText } from '@/components/ui/AppText';
import { CameraButton } from '@/components/controls/CameraButton';
import { Dial } from '@/components/controls/Dial';
import { colors } from '@/theme/tokens';
import * as Haptics from 'expo-haptics';

export type Section = 'Looks' | 'Camera' | 'Film';
const sections: Record<Section, SFSymbol> = {
  Looks: 'camera.filters',
  Camera: 'slider.horizontal.3',
  Film: 'film',
};
const film: Record<string, SFSymbol> = {
  Grain: 'aqi.medium',
  Halation: 'sun.max',
  Bloom: 'sparkles',
  Vignette: 'circle.dotted',
  'Roll-off': 'sun.min',
  Shadows: 'moon',
  Temperature: 'thermometer.sun',
  Contrast: 'circle.lefthalf.filled',
  Saturation: 'drop',
  Fade: 'circle.bottomhalf.filled',
};
export function ToolBar({
  section,
  pro,
  switchTo,
  action,
}: {
  section: Section;
  pro: boolean;
  switchTo: (value: Section) => void;
  action: ReactNode;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.tabs}
    >
      {(Object.keys(sections) as Section[])
        .filter((s) => pro || s !== 'Film')
        .map((s) => {
          const selected = section === s;
          return (
            <Pressable
              key={s}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={({ pressed }) => [styles.tab, pressed && styles.dim]}
              onPress={() => {
                switchTo(s);
                void Haptics.selectionAsync();
              }}
            >
              <SymbolView
                name={sections[s]}
                size={16}
                weight="medium"
                tintColor={selected ? colors.accent : colors.secondary}
                style={styles.icon}
              />
              <AppText
                variant="control"
                tone={selected ? 'accent' : 'secondary'}
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
              >
                {s}
              </AppText>
              {selected && <View style={styles.line} />}
            </Pressable>
          );
        })}
      {action}
    </ScrollView>
  );
}
export function ToolRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
      contentContainerStyle={styles.options}
    >
      {children}
    </ScrollView>
  );
}
type ControlValues = { values: CameraValues; disabled: boolean };

const FilmButton = memo(function FilmButton({
  k,
  icon,
  selected,
  select,
  values,
}: {
  k: string;
  icon: SFSymbol;
  selected: boolean;
  select: (key: string) => void;
  values: CameraValues;
}) {
  const active = useSyncExternalStore(values.subscribe, () => !!values.effects()[k]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={k}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.film, pressed && styles.dim]}
      onPress={() => {
        select(k);
        void Haptics.selectionAsync();
      }}
    >
      <View style={[styles.tile, selected && styles.chosen]}>
        <SymbolView name={icon} tintColor={selected ? colors.accent : colors.primary} size={21} />
        {active && <View style={styles.dot} />}
      </View>
      <AppText variant="label" maxFontSizeMultiplier={1.2} tone={selected ? 'accent' : 'primary'}>
        {k}
      </AppText>
    </Pressable>
  );
});

function FilmDial({ values, disabled, name }: ControlValues & { name: string }) {
  const value = useSyncExternalStore(values.subscribe, () => values.effects()[name] ?? 0);
  const change = useCallback((v: number) => values.setEffect(name, v), [values, name]);
  return (
    <Dial
      label={name}
      min={['Shadows', 'Temperature', 'Contrast', 'Saturation'].includes(name) ? -1 : 0}
      max={1}
      value={value}
      change={change}
      disabled={disabled}
    />
  );
}

export const FilmControls = memo(function FilmControls({ values, disabled }: ControlValues) {
  const [key, setKey] = useState('Grain');
  return (
    <View style={styles.panel}>
      <ToolRow>
        {Object.entries(film).map(([k, icon]) => (
          <FilmButton
            key={k}
            k={k}
            icon={icon}
            selected={key === k}
            select={setKey}
            values={values}
          />
        ))}
      </ToolRow>
      <View style={styles.dial}>
        <FilmDial values={values} disabled={disabled} name={key} />
      </View>
    </View>
  );
});

export type Capabilities = {
  limits?: Record<string, [number, number, number]>;
  formats?: string[];
  modes?: string[];
  flash?: boolean;
  torch?: boolean;
};
type SettingsProps = ControlValues & {
  caps: Capabilities;
  pro: boolean;
  panel: ReactNode;
  setVideoMode: (name: string) => void;
  format: string;
  selectFormat: (key: string) => void;
  keep: boolean;
  toggleKeep: () => void;
  torch: boolean;
  adjust: (key: string, value: number) => Promise<boolean>;
  tool: string;
  choose: (name: string) => void;
};
function ManualDial({
  values,
  disabled,
  tool,
  range,
  adjust,
}: Pick<SettingsProps, 'values' | 'disabled' | 'tool' | 'adjust'> & {
  range: [number, number, number];
}) {
  const value = useSyncExternalStore(values.subscribe, () => values.manual(tool) ?? range[2]);
  const change = useCallback((v: number) => adjust(tool, v), [tool, adjust]);
  return (
    <Dial
      label={tool}
      confirmedValue
      min={range[0]}
      max={range[1]}
      value={value}
      change={change}
      disabled={disabled}
    />
  );
}

export function CameraControls({
  caps,
  pro,
  panel,
  setVideoMode,
  format,
  selectFormat,
  keep,
  toggleKeep,
  torch,
  adjust,
  values,
  disabled,
  tool,
  choose,
}: SettingsProps) {
  const range = caps.limits?.[tool];
  const customExposure = useSyncExternalStore(values.subscribe, values.customExposure);
  return (
    <View style={styles.panel}>
      <ToolRow>
        {caps.torch && (
          <CameraButton
            icon={torch ? 'flashlight.on.fill' : 'flashlight.off.fill'}
            title="Torch"
            label="Toggle torch"
            selected={torch}
            onPress={() => adjust('Torch', Number(!torch))}
          />
        )}
        <CameraButton
          icon="square.on.square"
          title="Original"
          label="Save an ungraded copy"
          selected={keep}
          onPress={toggleKeep}
        />
        {pro &&
          Object.keys(caps.limits ?? {}).map((k) => (
            <CameraButton
              key={k}
              title={k === 'Shutter ms' ? 'Shutter' : k}
              label={k === 'EV' && customExposure ? 'EV requires automatic exposure' : k}
              disabled={k === 'EV' && customExposure}
              selected={tool === k}
              onPress={() => choose(tool === k ? '' : k)}
            />
          ))}
        {panel}
      </ToolRow>
      {pro && range && range[1] > range[0] ? (
        <View style={styles.dial}>
          <ManualDial
            values={values}
            disabled={disabled || (tool === 'EV' && customExposure)}
            tool={tool}
            range={range}
            adjust={adjust}
          />
        </View>
      ) : pro && !!(caps.formats?.length || caps.modes?.length) ? (
        <ToolRow>
          {caps.modes?.map((k) => (
            <CameraButton
              key={k}
              icon="video"
              title={k}
              label={k + ' video'}
              onPress={() => setVideoMode(k)}
            />
          ))}
          {caps.formats?.map((k) => (
            <CameraButton
              key={k}
              title={k}
              label={k + ' fps'}
              selected={format === k}
              onPress={() => selectFormat(k)}
            />
          ))}
        </ToolRow>
      ) : (
        <AppText variant="control" tone="secondary" style={styles.description}>
          {keep ? 'Save both the original and the edit' : 'Save the edited version only'}
        </AppText>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  bar: { minHeight: 46, flexGrow: 0 },
  tabs: {
    flexGrow: 1,
    minHeight: 46,
    paddingHorizontal: 8,
    flexDirection: 'row',
    gap: 3,
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
  },
  tab: {
    flexGrow: 1,
    minWidth: 44,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 46,
  },
  icon: { height: 18, width: 18 },
  line: {
    position: 'absolute',
    bottom: 0,
    height: 2,
    width: 26,
    borderRadius: 1,
    backgroundColor: colors.accent,
  },
  panel: { minHeight: 130, justifyContent: 'space-evenly' },
  row: { flexGrow: 0 },
  options: { alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  film: { minWidth: 66, alignItems: 'center', gap: 6 },
  tile: {
    borderRadius: 22,
    width: 44,
    height: 44,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chosen: { backgroundColor: colors.selected, borderWidth: 1, borderColor: colors.accent },
  dot: {
    backgroundColor: colors.accent,
    width: 5,
    height: 5,
    borderRadius: 3,
    position: 'absolute',
    bottom: 4,
  },
  dial: { paddingHorizontal: 20 },
  dim: { opacity: 0.55 },
  description: { textAlign: 'center', paddingHorizontal: 14 },
});
