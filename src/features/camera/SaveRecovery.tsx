import { Modal, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassPanel } from '@/components/glass/GlassSurfaces';
import { useMotionPreference } from '@/components/glass/useGlassCapabilities';
import { Action } from '@/components/ui/Action';
import { colors, sizes, spacing, typography } from '@/theme';
import { copy } from './recordingUI';

type Props = {
  reason?: 'permission' | 'save' | 'scan';
  busy: boolean;
  retry: () => void;
  discard: () => void;
  settings: () => void;
};

export function SaveRecovery({ reason, busy, retry, discard, settings }: Props) {
  const reduced = useMotionPreference();
  return (
    <Modal transparent visible={!!reason} animationType={reduced ? 'none' : 'fade'}>
      <SafeAreaView style={styles.backdrop} accessibilityViewIsModal>
        <GlassPanel style={styles.panel} padding={0}>
          <ScrollView contentContainerStyle={styles.message}>
            <Text accessibilityRole="header" style={styles.title}>
              {busy ? copy.saving : copy.unsaved}
            </Text>
            <Text style={styles.text}>
              {reason === 'permission' ? copy.permission : copy.saveError}
            </Text>
            <Action label={copy.retry} disabled={busy} onPress={retry} />
            <Action label={copy.settings} disabled={busy} onPress={settings} />
            {reason !== 'scan' && <Action label={copy.discard} disabled={busy} onPress={discard} />}
          </ScrollView>
        </GlassPanel>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing[16],
    backgroundColor: colors.overlay.scrim,
  },
  panel: { flexShrink: 1, width: '100%', maxWidth: sizes.minimumTarget * 9, alignSelf: 'center' },
  message: { padding: spacing[20], gap: spacing[12] },
  title: { ...typography.sectionTitle, color: colors.text.primary, textAlign: 'center' },
  text: { ...typography.body, color: colors.overlay.secondary, textAlign: 'center' },
});
