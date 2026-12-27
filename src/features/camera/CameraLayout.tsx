import type { ReactNode } from 'react';
import { Animated, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassPanel } from '@/components/glass/GlassSurfaces';
import { usePanelTransition } from '@/components/motion/useMotion';
import { colors, motion, sizes, spacing } from '@/theme';
import { cameraLayoutMetrics } from './cameraLayoutMetrics';
import { CameraTopBar, type CameraTopControls } from './CameraTopBar';
import { useRecordingFade } from './RecordingIndicator';
import { hideCameraControls } from './recordingUI';
import { CameraFocusOverlay } from './focus/CameraFocusOverlay';
import type { FocusConfig } from './focus/useFocusInteraction';

type Props = {
  preview: ReactNode;
  focus?: FocusConfig;
  topControls: CameraTopControls;
  looks: ReactNode;
  compare: ReactNode;
  lenses: ReactNode;
  recordingZoom?: boolean;
  mode: ReactNode;
  gallery: ReactNode;
  shutter: ReactNode;
  flip: ReactNode;
  panelOpen: boolean;
  panelDisabled: boolean;
  dismiss: () => void;
  children: ReactNode;
};

export function CameraLayout({
  preview,
  focus,
  topControls,
  looks,
  compare,
  lenses,
  recordingZoom,
  mode,
  gallery,
  shutter,
  flip,
  panelOpen,
  panelDisabled,
  dismiss,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const {
    edge,
    margin,
    gap,
    compact,
    rowWidth,
    modeHeight,
    selectorWidth,
    bottomHeight,
    panelSpace,
    previewBottom,
  } = cameraLayoutMetrics(width, height, insets, fontScale, sizes, motion.panel.enterOffset);
  const transition = usePanelTransition(panelOpen);
  const inactive = panelDisabled || !panelOpen;
  const chrome = useRecordingFade(hideCameraControls(topControls.readout));
  const visibility = { opacity: chrome.opacity };
  const touches = chrome.hidden ? 'none' : 'box-none';
  return (
    <View style={styles.screen}>
      {/* Never key or transform the native gesture surface with a layout change. */}
      <View
        style={[
          StyleSheet.absoluteFill,
          { top: insets.top, left: edge, right: edge, bottom: previewBottom },
        ]}
      >
        <CameraFocusOverlay
          config={transition.mounted ? undefined : focus}
          top={sizes.minimumTarget + 2 * gap}
          bottom={insets.bottom + gap + bottomHeight - previewBottom + gap}
        >
          {preview}
        </CameraFocusOverlay>
      </View>
      <View
        pointerEvents="box-none"
        style={[
          StyleSheet.absoluteFill,
          {
            top: insets.top + gap + sizes.minimumTarget,
            bottom: insets.bottom + gap,
            left: edge + margin,
            right: edge + margin,
          },
        ]}
      >
        <View
          pointerEvents="box-none"
          style={[styles.middle, { marginTop: gap, marginBottom: motion.panel.enterOffset }]}
        >
          {transition.mounted && (
            <Animated.View
              pointerEvents={!panelOpen ? 'none' : panelDisabled ? 'box-only' : 'auto'}
              accessibilityElementsHidden={inactive}
              onAccessibilityEscape={inactive ? undefined : dismiss}
              style={[styles.panel, { maxHeight: panelSpace }, transition.style]}
            >
              {children}
            </Animated.View>
          )}
        </View>
        <View pointerEvents="box-none" style={[styles.bottom, { height: bottomHeight }]}>
          <Animated.View
            pointerEvents={recordingZoom ? 'box-none' : touches}
            accessibilityElementsHidden={chrome.hidden && !recordingZoom}
            style={[
              styles.zoom,
              !recordingZoom && visibility,
              compact ? { left: 0, width: selectorWidth } : styles.stacked,
            ]}
          >
            {!compact && (
              <View pointerEvents="box-none" style={styles.slot}>
                {!recordingZoom && looks}
              </View>
            )}
            <View pointerEvents="box-none" style={styles.lenses}>
              {lenses}
            </View>
            {!compact && (
              <View pointerEvents="box-none" style={styles.slot}>
                {!recordingZoom && compare}
              </View>
            )}
          </Animated.View>
          <Animated.View
            pointerEvents={touches}
            accessibilityElementsHidden={chrome.hidden}
            style={[
              styles.mode,
              visibility,
              { width: selectorWidth, height: modeHeight },
              compact ? { right: 0 } : { bottom: sizes.button.shutter + gap },
            ]}
          >
            {mode}
          </Animated.View>
          <View
            pointerEvents="box-none"
            style={[styles.capture, { width: rowWidth }, !compact && styles.base]}
          >
            <Animated.View
              pointerEvents={touches}
              accessibilityElementsHidden={chrome.hidden}
              style={[styles.side, visibility]}
            >
              {gallery}
            </Animated.View>
            {shutter}
            <Animated.View
              pointerEvents={touches}
              accessibilityElementsHidden={chrome.hidden}
              style={[styles.side, visibility]}
            >
              {flip}
            </Animated.View>
          </View>
        </View>
      </View>
      <CameraTopBar
        {...topControls}
        chrome={chrome}
        compact={compact}
        edge={edge}
        top={insets.top + gap}
        gap={gap}
        toolsOpen={panelOpen}
        toolsMounted={transition.mounted}
        dismissTools={dismiss}
        panelSpace={panelSpace}
        looksButton={compact && looks}
        compareButton={compact && compare}
      />
    </View>
  );
}

export function CameraToolPanel({ children }: { children: ReactNode }) {
  return (
    <GlassPanel padding={0} gap={0} style={styles.surface}>
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustContentInsets={false}
      >
        {children}
      </ScrollView>
    </GlassPanel>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  middle: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  panel: { width: '100%', maxWidth: sizes.minimumTarget * 12, flexShrink: 1, gap: spacing[8] },
  surface: { flexShrink: 1 },
  bottom: { justifyContent: 'center', alignItems: 'center' },
  zoom: {
    position: 'absolute',
    height: sizes.minimumTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
  },
  stacked: { top: 0, width: '100%', maxWidth: sizes.minimumTarget * 9 },
  slot: { width: sizes.minimumTarget, alignItems: 'center' },
  lenses: { flex: 1, alignItems: 'center' },
  mode: { position: 'absolute', justifyContent: 'center' },
  capture: {
    position: 'absolute',
    height: sizes.button.shutter,
    alignItems: 'center',
    flexDirection: 'row',
  },
  base: { bottom: 0 },
  side: { flex: 1, alignItems: 'center' },
});
