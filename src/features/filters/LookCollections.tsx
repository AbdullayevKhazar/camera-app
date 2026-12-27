import { memo, useCallback, useLayoutEffect, useRef } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { GlassCapsule } from '@/components/glass/GlassSurfaces';
import { useSelectionMotion } from '@/components/motion/useMotion';
import { colors, radius, sizes, spacing, typography } from '@/theme';
import { collections } from './catalog';
import type { LookGroup } from './reel';

const groups = [
  { id: 'all', name: 'All' },
  ...collections,
  { id: 'legacy', name: 'Legacy' },
] as const;

type Props = {
  group: LookGroup;
  choose: (group: LookGroup) => void;
  disabled: boolean;
  reduced: boolean;
};

export const LookCollections = memo(function LookCollections({
  group,
  choose,
  disabled,
  reduced,
}: Props) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const width = useRef(0);
  const centers = useRef(new Map<LookGroup, number>());
  const reveal = useCallback(
    (animated: boolean) => {
      const x = centers.current.get(group);
      if (x !== undefined && width.current > 0) {
        scroll.current?.scrollTo({
          x: Math.max(0, x - width.current / 2),
          animated: animated && !reduced,
        });
      }
    },
    [group, reduced],
  );
  useLayoutEffect(() => reveal(true), [reveal]);
  const favorites = group === 'favorites';
  return (
    <GlassCapsule style={styles.capsule}>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel="Favorites"
        accessibilityState={{ selected: favorites, disabled }}
        disabled={disabled}
        style={styles.target}
        onPress={() => choose('favorites')}
      >
        <SymbolView
          name={favorites ? 'heart.fill' : 'heart'}
          size={18}
          tintColor={favorites ? colors.icon.active : colors.icon.primary}
        />
      </Pressable>
      <View style={styles.divider} />
      <ScrollView
        ref={scroll}
        horizontal
        style={styles.tabs}
        scrollEnabled={!disabled}
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        onLayout={(e) => {
          width.current = e.nativeEvent.layout.width;
          reveal(false);
        }}
        onContentSizeChange={() => reveal(false)}
      >
        {groups.map(({ id, name }) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            disabled={disabled}
            accessibilityState={{ selected: group === id, disabled }}
            style={styles.target}
            onPress={() => choose(id)}
            onLayout={(e) => {
              const box = e.nativeEvent.layout;
              centers.current.set(id, box.x + box.width / 2);
              if (group === id) reveal(false);
            }}
          >
            <CollectionTitle name={name} active={group === id} />
          </Pressable>
        ))}
      </ScrollView>
    </GlassCapsule>
  );
});

function CollectionTitle({ name, active }: { name: string; active: boolean }) {
  const opacity = useSelectionMotion(active);
  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.highlight, { opacity }]} />
      <Text
        maxFontSizeMultiplier={1.3}
        numberOfLines={1}
        style={[styles.label, active && styles.active]}
      >
        {name}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  capsule: { width: '100%', paddingHorizontal: spacing[4], gap: 0 },
  target: {
    minHeight: sizes.minimumTarget,
    minWidth: sizes.minimumTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: spacing[20],
    backgroundColor: colors.separator.overlay,
  },
  row: { paddingHorizontal: spacing[4], alignItems: 'center' },
  highlight: {
    ...StyleSheet.absoluteFill,
    top: spacing[6],
    bottom: spacing[6],
    backgroundColor: colors.separator.surface,
    borderRadius: radius.pill,
  },
  label: { ...typography.control, color: colors.text.primary, paddingHorizontal: spacing[12] },
  active: { color: colors.control.active },
  tabs: { flex: 1, height: sizes.minimumTarget },
});
