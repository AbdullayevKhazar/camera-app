import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import type { PermissionState } from 'react-native-vision-camera';

import { Action } from '@/components/ui/Action';
import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { openSettings } from '@/features/camera/openSettings';
import { colors, spacing } from '@/theme/tokens';
import { expo } from '../../../app.json';

type EntryProps = { permission: PermissionState } | { message: string };

export function EntryScreen(props: EntryProps) {
  const [requesting, setRequesting] = useState(false);

  async function requestCamera(permission: PermissionState) {
    setRequesting(true);
    try {
      await permission.requestPermission();
    } catch {
      Alert.alert('Could not request camera access', 'Please try again.');
    } finally {
      setRequesting(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} alwaysBounceVertical={false}>
        <View aria-hidden style={styles.mark}>
          <View style={styles.stripe} />
          <View style={[styles.stripe, styles.middle]} />
          <View style={[styles.stripe, styles.base]} />
        </View>
        <AppText variant="title" accessibilityRole="header" style={styles.center}>
          {expo.name}
        </AppText>
        <AppText variant="caption" tone="secondary" style={styles.center}>
          CINEMA CAMERA
        </AppText>
        <View style={styles.access}>
          {'message' in props ? (
            <AppText variant="body" style={styles.center}>
              {props.message}
            </AppText>
          ) : props.permission.status === 'restricted' ? (
            <AppText variant="body" style={styles.center}>
              Camera access is restricted on this iPhone.
            </AppText>
          ) : props.permission.canRequestPermission ? (
            <Action
              label="Allow camera access"
              onPress={() => requestCamera(props.permission)}
              disabled={requesting}
            />
          ) : (
            <>
              <AppText variant="body" style={styles.center}>
                Allow camera access in Settings to take photos.
              </AppText>
              <Action label="Open Settings" onPress={openSettings} />
            </>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  center: {
    textAlign: 'center',
  },
  access: { marginTop: spacing.xl, gap: spacing.md, alignItems: 'center' },
  mark: {
    gap: spacing.xs,
    marginBottom: spacing.md,
    transform: [{ skewX: '-18deg' }],
  },
  stripe: {
    width: 48,
    height: 12,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  middle: { width: 34 },
  base: { width: 16 },
});
