import { memo, useState } from 'react';
import { Alert, Animated, Linking, Pressable, StyleSheet, View } from 'react-native';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { usePressFeedback, useSelectionMotion } from '@/components/motion/useMotion';
import { SymbolView } from 'expo-symbols';
import { colors, radius, sizes } from '@/theme';

function openPhotos() {
  void Linking.openURL('photos-redirect://').catch(() =>
    Alert.alert('Open Photos', 'View your saved captures in the Photos app.'),
  );
}

// Only the cache thumbnail reaches this view. Never open the Photos source.
export const GalleryShortcut = memo(function GalleryShortcut({
  uri,
  lastSaved,
  disabled,
}: {
  uri?: string;
  lastSaved?: string;
  disabled: boolean;
}) {
  const [loaded, setLoaded] = useState<string>();
  const visible = !!uri && uri === loaded && !!lastSaved;
  const video = lastSaved?.endsWith('.mov');
  const { scale, onPressIn, onPressOut } = usePressFeedback(disabled);
  const fade = useSelectionMotion(visible);
  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={video ? 'Open Photos, last capture was video' : 'Open Photos'}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={openPhotos}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
    >
      <Animated.View style={{ transform: [{ scale }], opacity: disabled ? 0.5 : 1 }}>
        <GlassSurface cornerRadius={radius[12]} style={styles.frame}>
          <Animated.View
            style={{ opacity: fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}
          >
            <SymbolView
              name={video ? 'video.fill' : 'photo.on.rectangle'}
              size={sizes.icon.standard}
              tintColor={colors.icon.primary}
            />
          </Animated.View>
          {uri && (
            <Animated.Image
              key={uri}
              source={{ uri }}
              resizeMode="cover"
              style={[StyleSheet.absoluteFill, { opacity: fade }]}
              onLoad={() => setLoaded(uri)}
              onError={() => setLoaded(undefined)}
            />
          )}
          <View pointerEvents="none" style={styles.border} />
        </GlassSurface>
      </Animated.View>
    </Pressable>
  );
});
const styles = StyleSheet.create({
  frame: {
    width: sizes.minimumTarget,
    height: sizes.minimumTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  border: {
    ...StyleSheet.absoluteFill,
    borderCurve: 'continuous',
    borderRadius: radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.separator.overlay,
  },
});
