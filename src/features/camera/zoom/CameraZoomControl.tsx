import { memo, useMemo, type ComponentProps } from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePanelTransition } from '@/components/motion/useMotion';
import { sizes, spacing } from '@/theme';
import { lensButtons, PhysicalLenses, PresetFace, ZoomPresetSelector } from './ZoomPresetSelector';
import { useDisplayValue, ZoomValueDisplay } from './ZoomValueDisplay';
import { ZoomWheel } from './ZoomWheel';
import { useCameraZoom } from './useCameraZoom';
import { useZoomGesture } from './useZoomGesture';
import { zoomRange, zoomLabel, type ZoomRange, type ZoomSource } from './zoom';

type NumericProps = {
  source: ZoomSource;
  recording: boolean;
  disabled?: boolean;
  physical?: LensProps;
};
type LensProps = ComponentProps<typeof PhysicalLenses>;

// A numeric selector requires an authoritative read/write source. Physical
// lens selection remains separate and never claims an inferred zoom value.
export const CameraZoomControl = memo(function CameraZoomControl(props: LensProps | NumericProps) {
  return 'source' in props ? <NumericControl {...props} /> : <PhysicalLenses {...props} />;
});

function NumericControl(props: NumericProps) {
  const range = useMemo(() => zoomRange(props.source.capabilities), [props.source.capabilities]);
  if (!range || !Number.isFinite(props.source.read())) return null;
  return <Selector {...props} range={range} />;
}

type ItemProps = {
  source: ZoomSource;
  range: ZoomRange;
  gesture: ReturnType<typeof useZoomGesture>;
  zoom: ReturnType<typeof useCameraZoom>;
  preset: ZoomRange['presets'][number];
};

function Preset({ source, range, gesture, zoom, preset }: ItemProps) {
  const selected = preset === zoom.active;
  const label = zoomLabel(preset.value);
  const value = useDisplayValue(source, range, selected);
  const optical = preset.optical && (!selected || Math.abs(value - preset.value) < 0.005);
  return (
    <View
      {...gesture.responders(preset.value)}
      accessible
      accessibilityRole={selected ? 'adjustable' : 'button'}
      accessibilityLabel={label + (optical ? ' optical lens' : ' zoom')}
      accessibilityValue={selected ? { text: zoomLabel(value) } : undefined}
      accessibilityState={{ selected, disabled: !zoom.enabled }}
      accessibilityActions={
        selected
          ? [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]
          : [{ name: 'activate' }]
      }
      onAccessibilityAction={(event) => {
        const action = event.nativeEvent.actionName;
        if (action === 'activate') zoom.select(preset.value);
        else if (action === 'increment' || action === 'decrement') {
          const next = zoom.read() + (action === 'increment' ? 0.1 : -0.1);
          zoom.select(next);
        }
      }}
      style={[styles.target, !zoom.enabled && styles.disabled]}
    >
      <PresetFace selected={selected} digital={!optical} label={label}>
        {selected ? <ZoomValueDisplay value={value} continuous={gesture.open} /> : undefined}
      </PresetFace>
    </View>
  );
}

function Selector({
  source,
  range,
  recording,
  physical,
  disabled = false,
}: NumericProps & { range: ZoomRange }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const diameter = Math.min(
    sizes.minimumTarget * 9,
    width - 2 * (Math.max(insets.left, insets.right) + sizes.screenHorizontalPadding),
    height - insets.top - insets.bottom,
  );
  const zoom = useCameraZoom(source, range, recording, disabled);
  const gesture = useZoomGesture(
    source,
    range,
    zoom.enabled,
    zoom.read,
    zoom.send,
    zoom.select,
    diameter,
  );
  const transition = usePanelTransition(gesture.open);

  return (
    <View style={styles.container} pointerEvents="box-none">
      {transition.mounted && (
        <Animated.View pointerEvents="none" style={[styles.wheel, transition.style]}>
          <ZoomWheel
            source={source}
            range={range}
            diameter={diameter}
            position={gesture.position}
          />
        </Animated.View>
      )}
      <ZoomPresetSelector dragging={gesture.open} activeIndex={range.presets.indexOf(zoom.active)}>
        {range.presets.map((preset) => (
          <Preset
            key={preset.value}
            source={source}
            range={range}
            gesture={gesture}
            zoom={zoom}
            preset={preset}
          />
        ))}
        {physical && !recording
          ? lensButtons({
              ...physical,
              lenses: physical.lenses.filter((lens) => lens.id !== physical.selected),
              disabled: physical.disabled || gesture.open,
            })
          : []}
      </ZoomPresetSelector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', maxWidth: '100%' },
  wheel: { position: 'absolute', bottom: sizes.capsuleHeight + spacing[8] },
  target: { minHeight: sizes.minimumTarget, width: sizes.button.large, justifyContent: 'center' },
  disabled: { opacity: 0.5 },
});
