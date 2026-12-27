import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassIconButton, GlassSelectableButton } from '@/components/glass/GlassButtons';
import { GlassPanel } from '@/components/glass/GlassSurfaces';
import { colors, sizes, spacing, textScaling, typography } from '@/theme';
import { haptics } from '@/utilities/haptics';
import type { Capabilities } from './CameraTools';
import { canSelectFormat, currentFormat, resolutionLabel, videoFormats } from './cameraFormats';

export type FormatProps = {
  caps: Capabilities;
  video: boolean;
  mode: string;
  format: string;
  pro: boolean;
  disabled: boolean;
  selectFormat: (key: string) => Promise<void>;
  setVideoMode: (mode: string) => void;
};

export function CameraFormatPanel({
  caps,
  video,
  mode,
  format,
  pro,
  disabled,
  selectFormat,
  setVideoMode,
  dismiss,
}: FormatProps & { dismiss: () => void }) {
  const table = useMemo(() => videoFormats(caps.formats), [caps.formats]);
  const directModes = caps.modes?.filter((key) => key === 'HDR' || key === 'Apple Log') ?? [];
  const editable = video && mode === 'SDR' && pro;
  const { label, fps } = currentFormat(video, mode, format, caps);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const locked = disabled || pending;

  function choose(key: string) {
    if (sending.current || !canSelectFormat(key, format, caps, video, mode, pro, locked)) return;
    sending.current = true;
    setPending(true);
    haptics.selection();
    void selectFormat(key).finally(() => {
      sending.current = false;
      setPending(false);
    });
  }

  return (
    <GlassPanel padding={0} gap={0} style={styles.panel}>
      <ScrollView
        bounces={false}
        automaticallyAdjustContentInsets={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <Text {...textScaling.control} accessibilityRole="header" style={styles.title}>
            {video ? 'Video format' : 'Photo format'}
          </Text>
          <Text
            {...textScaling.cameraValue}
            accessibilityState={{ selected: true }}
            style={styles.current}
          >
            {label}
            {fps ? ' · ' + fps + ' fps' : ''}
          </Text>
          <GlassIconButton
            symbol="xmark"
            accessibilityLabel="Close format panel"
            onPress={dismiss}
          />
        </View>
        {editable && table.rows.length > 0 && (
          <>
            <Text {...textScaling.metadata} style={styles.caption}>
              Resolution · Frames per second
            </Text>
            <ScrollView horizontal bounces={false} contentContainerStyle={styles.table}>
              {table.rows.map(([size, row]) => (
                <View key={size} style={styles.row}>
                  <Text {...textScaling.cameraValue} style={styles.resolution}>
                    {resolutionLabel(size)}
                  </Text>
                  {table.rates.map((rate) => {
                    const key = row.get(rate);
                    return (
                      <GlassSelectableButton
                        key={rate}
                        size="small"
                        label={String(rate)}
                        accessibilityLabel={size + ', ' + rate + ' frames per second'}
                        selected={key === format}
                        disabled={locked || !key}
                        onPress={() => {
                          if (key) choose(key);
                        }}
                      />
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </>
        )}
        {editable && directModes.length > 0 && (
          <View style={styles.modes}>
            {directModes.map((key) => (
              <GlassSelectableButton
                key={key}
                label={key}
                selected={false}
                disabled={locked}
                onPress={() => {
                  if (locked || sending.current) return;
                  sending.current = true;
                  haptics.selection();
                  dismiss();
                  setVideoMode(key);
                }}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </GlassPanel>
  );
}

const styles = StyleSheet.create({
  panel: { flexShrink: 1 },
  content: { padding: spacing[8], gap: spacing[4] },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing[6], paddingLeft: spacing[8] },
  title: { ...typography.control, color: colors.text.primary, flex: 1 },
  current: { ...typography.cameraValue, color: colors.control.active, flexShrink: 1 },
  caption: { ...typography.metadata, color: colors.text.secondary, marginHorizontal: spacing[8] },
  table: { flexDirection: 'column', flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  resolution: {
    ...typography.cameraValue,
    color: colors.text.primary,
    marginHorizontal: spacing[8],
    minWidth: sizes.minimumTarget,
    flexGrow: 1,
  },
  modes: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing[4],
  },
});
