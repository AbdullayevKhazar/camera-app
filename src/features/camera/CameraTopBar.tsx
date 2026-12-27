import { memo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { GlassIconButton, GlassToggleButton } from '@/components/glass/GlassButtons';
import { GlassCapsule } from '@/components/glass/GlassSurfaces';
import {
  useIconReplacement,
  useNumericTransition,
  usePanelTransition,
  usePressFeedback,
} from '@/components/motion/useMotion';
import { colors, sizes, spacing, textScaling, typography } from '@/theme';
import { CameraFormatPanel, type FormatProps } from './CameraFormatPanel';
import { currentFormat, lightControl, topBarState } from './cameraFormats';
import type { CameraValues } from './cameraValues';
import {
  RecordingStatus,
  RecordingWarning,
  type Notice,
  type useRecordingFade,
} from './RecordingIndicator';
import { copy, type RecordingReadout } from './recordingUI';

export type CameraTopControls = FormatProps & {
  ready: boolean;
  readout?: RecordingReadout;
  notice?: Notice;
  dismissNotice: () => void;
  flash: boolean;
  torch: boolean;
  onFlash: (value: boolean) => void;
  onTorch: (value: boolean) => void;
  toggleSettings: () => void;
  saved: boolean;
  compare: boolean;
  look: string;
  loading: boolean;
  values: CameraValues;
};

type Layout = {
  chrome: ReturnType<typeof useRecordingFade>;
  top: number;
  gap: number;
  edge: number;
  panelSpace: number;
  toolsOpen: boolean;
  toolsMounted: boolean;
  dismissTools: () => void;
  compact: boolean;
  compareButton: ReactNode;
  looksButton: ReactNode;
};

function CameraFlashButton({
  caps,
  video,
  mode,
  torch,
  flash,
  disabled,
  onFlash,
  onTorch,
}: CameraTopControls) {
  const control = lightControl(caps, video, mode);
  if (!control) return null;
  const isTorch = control === 'torch';
  const selected = isTorch ? torch : flash;
  return (
    <GlassToggleButton
      accessibilityLabel={isTorch ? 'Torch' : 'Flash'}
      selected={selected}
      disabled={disabled}
      symbol={
        isTorch
          ? selected
            ? 'flashlight.on.fill'
            : 'flashlight.off.fill'
          : selected
            ? 'bolt.fill'
            : 'bolt.slash'
      }
      onValueChange={isTorch ? onTorch : onFlash}
    />
  );
}

function CameraSettingsButton({
  open,
  disabled,
  onPress,
}: {
  open: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <GlassIconButton
      symbol={open ? 'xmark' : 'slider.horizontal.3'}
      accessibilityLabel={open ? 'Close tools' : 'Camera settings and tools'}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

function LookStrength({ values }: { values: CameraValues }) {
  const mix = useSyncExternalStore(values.subscribe, values.mix);
  return (
    <Text maxFontSizeMultiplier={1.25} style={styles.strength}>
      {Math.round(mix * 100)}%
    </Text>
  );
}

function CameraFormatCapsule({
  controls,
  open,
  onPress,
}: {
  controls: CameraTopControls;
  open: boolean;
  onPress: () => void;
}) {
  const { video, mode, format, caps, disabled, compare, look, loading, values } = controls;
  const { label, fps } = currentFormat(video, mode, format, caps);
  const rateStyle = useNumericTransition(fps ?? 0);
  const showLook = !!look && !compare && !fps;
  const { scale, onPressIn, onPressOut } = usePressFeedback(disabled);
  const saved = video && controls.saved && !open;
  const chevron = open ? 'chevron.up' : saved ? 'checkmark.circle.fill' : 'chevron.down';
  const icon = useIconReplacement(chevron);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open, disabled }}
      accessibilityLabel={
        compare
          ? 'Before'
          : (video ? 'Video format, ' : 'Photo format, ') +
            label +
            (fps ? ', ' + fps + ' frames per second' : '') +
            (showLook ? ', ' + look : '') +
            (saved ? ', ' + copy.saved : '')
      }
      disabled={disabled}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.target}
    >
      <GlassCapsule style={styles.capsule}>
        <Animated.View style={[styles.content, { transform: [{ scale }] }]}>
          <Text
            {...textScaling.cameraValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.3}
            style={styles.value}
          >
            {compare ? 'Before' : label}
          </Text>
          {fps && !compare ? (
            <>
              <Text maxFontSizeMultiplier={1.3} style={styles.dot}>
                ·
              </Text>
              <Animated.Text
                {...textScaling.cameraValue}
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                style={[styles.value, rateStyle]}
              >
                {fps}
              </Animated.Text>
            </>
          ) : null}
          {showLook && (
            <>
              <Text
                {...textScaling.control}
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
                style={styles.look}
              >
                {look}
              </Text>
              <LookStrength values={values} />
            </>
          )}
          {loading ? (
            <ActivityIndicator size="small" color={colors.control.active} />
          ) : (
            (!disabled || saved) && (
              <Animated.View style={icon}>
                <SymbolView
                  name={chevron}
                  size={sizes.icon.small}
                  tintColor={saved ? colors.control.active : colors.icon.primary}
                  style={styles.mark}
                />
              </Animated.View>
            )
          )}
        </Animated.View>
      </GlassCapsule>
    </Pressable>
  );
}

export const CameraTopBar = memo(function CameraTopBar(props: CameraTopControls & Layout) {
  const {
    ready,
    readout,
    chrome,
    disabled,
    mode,
    toolsOpen,
    toolsMounted,
    dismissTools,
    top,
    gap,
    edge,
    compact,
    panelSpace,
    compareButton,
    looksButton,
    saved,
  } = props;
  const [open, setOpen] = useState(false);
  const { available } = topBarState({ ready, disabled, recording: chrome.hidden, mode });
  const tools = ready && mode === 'SDR';
  if (open && !available) setOpen(false);
  const visible = open && available;
  // Capture outside taps immediately, including while the previous sheet exits.
  const transition = usePanelTransition(visible && !toolsMounted);
  const wing = compact ? sizes.minimumTarget * 2 + spacing[8] : sizes.minimumTarget;
  const inset = edge + sizes.screenHorizontalPadding;
  function dismiss() {
    setOpen(false);
  }
  function present() {
    if (!available) return;
    if (toolsOpen) dismissTools();
    setOpen(true);
  }
  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      accessibilityViewIsModal={visible}
    >
      <View pointerEvents="box-none" style={[styles.bar, { top, left: inset, right: inset }]}>
        <Animated.View
          accessibilityElementsHidden={visible || chrome.hidden}
          pointerEvents={chrome.hidden ? 'none' : 'box-none'}
          style={[styles.actions, { width: wing, opacity: chrome.opacity }]}
        >
          {tools && <CameraFlashButton {...props} />}
          {compareButton}
        </Animated.View>
        <Animated.View
          accessibilityElementsHidden={visible || !!readout}
          pointerEvents={readout ? 'none' : 'box-none'}
          style={[styles.center, { opacity: chrome.opacity }]}
        >
          {!readout &&
            ready &&
            (saved && !visible && !props.video ? (
              <View style={styles.target} pointerEvents="none">
                <GlassCapsule leadingSymbol="checkmark" style={styles.capsule}>
                  <Text
                    {...textScaling.control}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1.3}
                    style={styles.value}
                  >
                    {copy.saved}
                  </Text>
                </GlassCapsule>
              </View>
            ) : (
              <CameraFormatCapsule controls={props} open={visible} onPress={present} />
            ))}
        </Animated.View>
        <Animated.View
          accessibilityElementsHidden={visible || chrome.hidden}
          pointerEvents={chrome.hidden ? 'none' : 'box-none'}
          style={[styles.actions, styles.trailing, { width: wing, opacity: chrome.opacity }]}
        >
          {looksButton}
          {tools && (
            <CameraSettingsButton
              open={toolsOpen}
              disabled={disabled}
              onPress={props.toggleSettings}
            />
          )}
        </Animated.View>
        {readout && (
          <RecordingStatus
            key={readout.kind === 'recording' ? 'live' : 'progress'}
            readout={readout}
            format={currentFormat(props.video, mode, props.format, props.caps)}
          />
        )}
      </View>
      {props.notice && !visible && !toolsMounted && (
        <View
          pointerEvents="box-none"
          style={[StyleSheet.absoluteFill, { left: edge, right: edge }]}
        >
          <RecordingWarning
            notice={props.notice}
            dismiss={props.dismissNotice}
            top={top + sizes.minimumTarget + gap}
          />
        </View>
      )}
      {(visible || transition.mounted) && available && (
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents={visible ? 'box-none' : 'none'}
          accessibilityElementsHidden={!visible}
          onAccessibilityEscape={dismiss}
        >
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={dismiss} />
          {transition.mounted && !toolsMounted && (
            <View
              pointerEvents="box-none"
              style={{
                position: 'absolute',
                top: top + sizes.minimumTarget + gap,
                left: inset,
                right: inset,
                maxHeight: panelSpace,
              }}
            >
              <Animated.View style={[styles.popover, transition.style]}>
                <CameraFormatPanel {...props} disabled={!visible} dismiss={dismiss} />
              </Animated.View>
            </View>
          )}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    height: sizes.minimumTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[6],
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  trailing: { justifyContent: 'flex-end' },
  center: { flex: 1, alignItems: 'center' },
  target: {
    maxWidth: '100%',
    minWidth: sizes.minimumTarget,
    minHeight: sizes.minimumTarget,
    justifyContent: 'center',
  },
  capsule: { height: sizes.minimumTarget, paddingHorizontal: spacing[12] },
  content: { flexDirection: 'row', alignItems: 'center', gap: spacing[6], flexShrink: 1 },
  value: { ...typography.cameraValue, color: colors.text.primary, flexShrink: 1 },
  dot: { ...typography.cameraValue, color: colors.text.secondary },
  look: { ...typography.control, color: colors.text.primary, flexShrink: 3 },
  strength: { ...typography.cameraValue, color: colors.control.active },
  mark: { width: sizes.icon.small, height: sizes.icon.small },
  popover: {
    flexShrink: 1,
    alignSelf: 'center',
    width: '100%',
    maxWidth: sizes.minimumTarget * 9,
  },
});
