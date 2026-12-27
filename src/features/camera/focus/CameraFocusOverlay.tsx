import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { sizes } from '@/theme';
import { ExposureSlider, useExposureAccess } from './ExposureSlider';
import { FocusLockIndicator, FocusReticle } from './FocusReticle';
import { focusLayout, labels } from './focus';
import { useFocusInteraction, type FocusConfig, type LockControl } from './useFocusInteraction';

type Props = PropsWithChildren<{
  config?: FocusConfig;
  lock?: LockControl;
  top?: number;
  bottom?: number;
}>;

export function CameraFocusOverlay({
  config,
  lock: demoLock,
  children,
  top = 0,
  bottom = 0,
}: Props) {
  const interaction = useFocusInteraction(config, demoLock);
  const { target, bounds, frame, locked, lock } = interaction;
  const layout = target && focusLayout(target.point, bounds, top, bottom, sizes.minimumTarget);
  const exposure = config?.exposure;
  // VoiceOver users can adjust EV directly without synthesizing a camera tap.
  const { access } = useExposureAccess(layout?.slider ? undefined : exposure);
  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== bounds.width || height !== bounds.height)
          interaction.setBounds({ width, height });
      }}
    >
      {/* Observe the preview only. Sibling controls never bubble touches into this view. */}
      <View
        collapsable={false}
        style={StyleSheet.absoluteFill}
        {...interaction.touches}
        {...access}
        accessible={!!access || !!interaction.lockCenter}
        accessibilityLabel={
          access?.accessibilityLabel ?? (interaction.lockCenter ? labels.viewfinder : undefined)
        }
        accessibilityActions={
          interaction.lockCenter
            ? [
                ...(access?.accessibilityActions ?? []),
                { name: 'lock', label: interaction.lockLabel },
              ]
            : access?.accessibilityActions
        }
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'lock') interaction.lockCenter?.();
          else access?.onAccessibilityAction(event);
        }}
      >
        {children}
      </View>
      {target && layout && (
        <FocusReticle
          key={target.id}
          left={layout.left}
          top={layout.top}
          fading={interaction.fading}
          hide={interaction.hide}
        >
          {exposure && layout.slider && (
            <ExposureSlider
              control={exposure}
              layout={layout.slider}
              reticleLeft={layout.left}
              adjusting={interaction.adjusting}
              changeAdjustment={interaction.changeAdjustment}
              activity={interaction.activity}
            />
          )}
        </FocusReticle>
      )}
      {frame && locked && lock && (
        <FocusLockIndicator
          top={top}
          focus={lock.focus}
          exposure={lock.exposure}
          unlock={() => lock.request(null)}
        />
      )}
    </View>
  );
}
