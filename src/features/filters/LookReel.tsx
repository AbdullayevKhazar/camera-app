import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  Alert,
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type FlatListProps,
} from 'react-native';
import { requireNativeView } from 'expo';
import {
  documentDirectory,
  getInfoAsync,
  readAsStringAsync,
  writeAsStringAsync,
} from 'expo-file-system/legacy';
import { SymbolView } from 'expo-symbols';
import { colors, radius, sizes, spacing, typography } from '@/theme';
import { haptics } from '@/utilities/haptics';
import { CameraButton } from '@/components/controls/CameraButton';
import { useSelectionMotion } from '@/components/motion/useMotion';
import { CameraToolPanel } from '../camera/CameraLayout';
import type { CameraValues } from '../camera/cameraValues';
import { looks } from './looks';
import { profiles, type cameraLooks } from './catalog';
import { createFavorites } from './favorites';
import { LookCollections } from './LookCollections';
import { LookIntensity } from './LookIntensity';
import { groupItems, groupSelection, reelIndex, reelOrder, type LookGroup } from './reel';

const Thumbnail = memo(requireNativeView<ViewProps & { look: string }>('FrameThumbnail'));
const path = documentDirectory && documentDirectory + 'look-favorites-v1.json';
// The installed iOS legacy file API provides asynchronous atomic replacement.
const favorites = createFavorites(
  [...looks, ...profiles.map((p) => p.id)],
  async () => {
    if (!path) throw new Error('Documents unavailable');
    if (!(await getInfoAsync(path)).exists) return [];
    return JSON.parse(await readAsStringAsync(path));
  },
  async (ids) => {
    if (!path) throw new Error('Documents unavailable');
    await writeAsStringAsync(path, JSON.stringify(ids));
  },
  (operation) =>
    Alert.alert(operation === 'read' ? 'Could not open favorites' : 'Could not save favorites'),
);
const empty: readonly string[] = [];
type Props = {
  name: string;
  library: ReturnType<typeof cameraLooks>;
  rollback: number;
  loading: boolean;
  pro: boolean;
  values: CameraValues;
  onSelect: (name: string) => void;
  reduced: boolean;
  disabled: boolean;
  children: ReactNode;
};
type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
const step = 84;
const key = (id: string) => id || 'original';
const visibility = { itemVisiblePercentThreshold: 1 };

export function LookReel({ children, ...props }: Props) {
  const { name, library, pro, disabled, reduced, onSelect, values, rollback, loading } = props;
  const [width, setWidth] = useState(0);
  const ids = useSyncExternalStore(favorites.subscribe, favorites.read);
  const [group, setGroup] = useState<LookGroup>('all');
  const all = useMemo(() => reelOrder(looks, library.profileIds), [library]);
  const members = group === 'favorites' ? (ids ?? empty) : empty;
  const items = useMemo(
    () => groupItems(group, all, looks, profiles, members),
    [group, all, members],
  );
  // Failed switches and storage rollbacks can restore a look outside
  // the current section. Always reveal the actual native selection.
  if (!loading && group !== 'all' && !items.includes(name)) setGroup('all');
  const choose = useCallback(
    (next: LookGroup) => {
      if (disabled || group === next || (next === 'favorites' && !ids)) return;
      const options = groupItems(next, all, looks, profiles, ids ?? empty);
      const target = groupSelection(options, name, loading);
      setGroup(next);
      if (target !== undefined) onSelect(target);
      else haptics.selection();
    },
    [disabled, group, ids, all, name, loading, onSelect],
  );
  const saved = !!ids?.includes(name);
  const original = items.indexOf('');
  const previous = items[original - 1];
  const next = items[original + 1];
  return (
    <>
      <LookCollections group={group} choose={choose} disabled={disabled} reduced={reduced} />
      <CameraToolPanel>
        {children}
        <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {width > 0 && (
            <Strip
              key={group}
              items={items}
              width={width}
              name={name}
              library={library}
              pro={pro}
              disabled={disabled}
              reduced={reduced}
              rollback={rollback}
              onSelect={onSelect}
            />
          )}
        </View>
        <View style={styles.adjust}>
          {name ? (
            <>
              <CameraButton
                label="Return to original"
                icon="arrow.uturn.backward"
                disabled={disabled}
                onPress={() => onSelect('')}
              />
              <LookIntensity values={values} disabled={disabled} />
              <CameraButton
                label={saved ? 'Remove from favorites' : 'Add to favorites'}
                icon={saved ? 'heart.fill' : 'heart'}
                selected={saved}
                disabled={disabled || !ids || loading}
                onPress={() => {
                  if (group === 'favorites') setGroup('all');
                  favorites.toggle(name);
                  haptics.selection();
                }}
              />
            </>
          ) : (
            <>
              <CameraButton
                label="Previous look"
                icon="chevron.left"
                disabled={disabled || !previous}
                onPress={() => previous && onSelect(previous)}
              />
              <Text style={styles.hint} maxFontSizeMultiplier={1.2} numberOfLines={2}>
                {items.length === 1
                  ? 'Tap the heart on a look to save it'
                  : 'Swipe to preview looks'}
              </Text>
              <CameraButton
                label="Next look"
                icon="chevron.right"
                disabled={disabled || !next}
                onPress={() => next && onSelect(next)}
              />
            </>
          )}
        </View>
      </CameraToolPanel>
    </>
  );
}

type StripProps = Pick<
  Props,
  'name' | 'library' | 'pro' | 'disabled' | 'reduced' | 'rollback' | 'onSelect'
> & {
  width: number;
  items: readonly string[];
};

const Strip = memo(function Strip({
  width,
  items,
  name,
  library,
  pro,
  disabled,
  reduced,
  rollback,
  onSelect,
}: StripProps) {
  const scroll = useRef<FlatList<string>>(null);
  const index = Math.max(0, items.indexOf(name));
  const padding = (width - step) / 2;
  const [initial] = useState(() => ({ x: index * step, y: 0 }));
  const [visible, setVisible] = useState<readonly string[]>(empty);
  const last = useRef(name);
  const dragging = useRef(false);
  const previous = useRef({ width, items, rollback, disabled });
  const viewable = useCallback<NonNullable<FlatListProps<string>['onViewableItemsChanged']>>(
    ({ viewableItems }) => {
      const ids = viewableItems.map((token) => token.item);
      setVisible((old) =>
        old.length === ids.length && old.every((id, i) => id === ids[i]) ? old : ids,
      );
    },
    [],
  );

  useLayoutEffect(() => {
    const before = previous.current;
    const reset =
      before.items !== items ||
      before.width !== width ||
      before.rollback !== rollback ||
      before.disabled !== disabled;
    previous.current = { width, items, rollback, disabled };
    if (!reset && last.current === name) return;
    dragging.current = false;
    last.current = name;
    scroll.current?.scrollToOffset({ offset: index * step, animated: !reset && !reduced });
  }, [name, width, index, items, rollback, disabled, reduced]);

  const select = useCallback(
    (i: number) => {
      const id = items[i];
      if (disabled || id === undefined || last.current === id) return;
      last.current = id;
      onSelect(id);
    },
    [disabled, items, onSelect],
  );
  const center = useCallback(
    (i: number) => {
      if (disabled) return;
      dragging.current = false;
      scroll.current?.scrollToOffset({ offset: i * step, animated: !reduced });
      select(i);
    },
    [disabled, reduced, select],
  );

  // Let UIScrollView snap. Sample its predicted landing and reconcile the
  // final offset for interrupted flings. No per-frame JS selection listener.
  const land = (event: ScrollEvent, final: boolean) => {
    if (!dragging.current || disabled) return;
    const { contentOffset, targetContentOffset } = event.nativeEvent;
    const x = final ? contentOffset.x : (targetContentOffset?.x ?? contentOffset.x);
    if (final) dragging.current = false;
    select(reelIndex(x, step, items.length));
  };
  return (
    <FlatList
      ref={scroll}
      horizontal
      data={items}
      keyExtractor={key}
      scrollEnabled={!disabled && items.length > 1}
      directionalLockEnabled
      automaticallyAdjustContentInsets={false}
      contentContainerStyle={{ paddingHorizontal: padding }}
      contentOffset={initial}
      initialScrollIndex={Math.max(0, Math.round(initial.x / step) - Math.ceil(width / step / 2))}
      initialNumToRender={Math.ceil(width / step) + 2}
      maxToRenderPerBatch={4}
      windowSize={3}
      getItemLayout={(_, i) => ({ length: step, offset: padding + i * step, index: i })}
      viewabilityConfig={visibility}
      onViewableItemsChanged={viewable}
      snapToInterval={step}
      decelerationRate="fast"
      showsHorizontalScrollIndicator={false}
      onScrollBeginDrag={() => {
        dragging.current = true;
      }}
      onScrollEndDrag={(event) => land(event, false)}
      onMomentumScrollEnd={(event) => land(event, true)}
      renderItem={({ item, index: i }) => {
        const entry = library.resolve(item);
        return entry ? (
          <LookCell
            resource={entry.resource}
            label={entry.title || 'Original'}
            caption={entry.caption}
            i={i}
            active={name === item}
            locked={entry.premium && !pro}
            live={visible.includes(item)}
            center={center}
            disabled={disabled}
          />
        ) : null;
      }}
    />
  );
});

const LookCell = memo(function LookCell({
  resource,
  label,
  caption,
  i,
  active,
  locked,
  live,
  center,
  disabled,
}: {
  resource: string;
  label: string;
  caption: string;
  i: number;
  active: boolean;
  locked: boolean;
  live: boolean;
  center: (i: number) => void;
  disabled: boolean;
}) {
  const progress = useSelectionMotion(active, disabled);
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.93, 1] });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={locked ? label + ', Pro preview' : label}
      accessibilityHint={locked ? 'Preview this look. Pro is required to capture.' : undefined}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={() => center(i)}
      style={styles.cell}
    >
      <Animated.View style={[styles.frame, active && styles.selected, { transform: [{ scale }] }]}>
        <View style={styles.picture}>
          {live && (
            <Thumbnail look={resource} pointerEvents="none" style={StyleSheet.absoluteFill} />
          )}
        </View>
        {locked && (
          <View pointerEvents="none" accessibilityElementsHidden style={styles.lock}>
            <SymbolView
              name="lock.fill"
              size={10}
              tintColor={colors.icon.primary}
              style={styles.lockIcon}
            />
          </View>
        )}
      </Animated.View>
      <Text
        style={[styles.caption, active && styles.active]}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.16}
        numberOfLines={1}
      >
        {caption}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  track: { height: 92, paddingTop: spacing[6] },
  cell: { width: step, alignItems: 'center', justifyContent: 'center', gap: spacing[4] },
  frame: {
    width: 80,
    height: 62,
    borderRadius: radius[16],
    borderCurve: 'continuous',
    padding: 2,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  picture: {
    flex: 1,
    borderRadius: radius[12],
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: colors.surface.raised,
  },
  lock: {
    position: 'absolute',
    top: spacing[6],
    right: spacing[6],
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
    height: 18,
    borderRadius: radius.pill,
    backgroundColor: colors.overlay.scrim,
  },
  lockIcon: { width: 10, height: 10 },
  selected: { borderColor: colors.control.active },
  caption: {
    ...typography.metadata,
    color: colors.text.primary,
    maxWidth: step - spacing[4],
    textAlign: 'center',
  },
  active: { color: colors.control.active },
  adjust: {
    minHeight: sizes.minimumTarget,
    paddingHorizontal: spacing[8],
    paddingBottom: spacing[4],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[4],
  },
  hint: { ...typography.control, flexShrink: 1, color: colors.text.secondary, textAlign: 'center' },
});
