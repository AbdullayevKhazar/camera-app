import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  GlassIconButton,
  GlassSelectableButton,
  GlassToggleButton,
} from '@/components/glass/GlassButtons';
import {
  GlassBadge,
  GlassCapsule,
  GlassFloatingPanel,
  GlassPanel,
  GlassToolbar,
} from '@/components/glass/GlassSurfaces';
import { GlassSegmentedControl } from '@/components/glass/GlassSegmentedControl';
import { colors, spacing, typography } from '@/theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const landscape = require('./fronalpstock.jpg');
const modes = [
  { value: 'photo', label: 'PHOTO' },
  { value: 'video', label: 'VIDEO' },
];
const rates = [
  { value: '24', label: '24' },
  { value: '30', label: '30' },
  { value: '60', label: '60', disabled: true },
];
const filters = ['Original', 'Mono', 'Warm'];
const backgrounds = ['Photo', 'Dark', 'Light'];

export default function SurfaceShowcase() {
  const [scene, setScene] = useState(0);
  const [zoom, setZoom] = useState('1×');
  const [mode, setMode] = useState('photo');
  const [rate, setRate] = useState('30');
  const [grid, setGrid] = useState(false);
  const [opaque, setOpaque] = useState(false);
  const material = opaque ? 'opaque' : undefined;
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('Original');
  return (
    <View style={[styles.screen, scene === 2 && styles.light]}>
      {scene === 0 && (
        <Image
          source={landscape}
          style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
          resizeMode="cover"
        />
      )}
      <SafeAreaView style={styles.safe}>
        <GlassToolbar separators material={material}>
          <GlassIconButton
            symbol="photo"
            accessibilityLabel={'Change background, ' + backgrounds[scene]}
            onPress={() => setScene((previous) => (previous + 1) % backgrounds.length)}
          />
          <GlassToggleButton
            symbol="grid"
            accessibilityLabel="Grid"
            selected={grid}
            onValueChange={setGrid}
          />
          <GlassIconButton
            symbol="camera.filters"
            accessibilityLabel="Filters"
            onPress={() => setOpen((previous) => !previous)}
          />
          <GlassBadge label="HDR" variant="active" />
          <GlassBadge label="4K" />
          <GlassToggleButton
            symbol="circle.lefthalf.filled"
            accessibilityLabel="Force opaque surfaces"
            selected={opaque}
            onValueChange={setOpaque}
          />
        </GlassToolbar>
        <ScrollView contentContainerStyle={styles.content}>
          <GlassCapsule style={styles.zoom} material={material}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {['0.5×', '1×', '2×'].map((item) => (
                <GlassSelectableButton
                  key={item}
                  label={item}
                  selected={zoom === item}
                  onPress={() => setZoom(item)}
                />
              ))}
            </ScrollView>
          </GlassCapsule>
          <GlassSegmentedControl
            material={material}
            options={modes}
            value={mode}
            onValueChange={setMode}
            accessibilityLabel="Capture mode"
          />
          <GlassPanel
            material={material}
            header={
              <Text accessibilityRole="header" style={styles.heading}>
                Manual settings
              </Text>
            }
          >
            <View style={styles.values}>
              <GlassCapsule size="compact" leadingSymbol="camera.aperture">
                ISO 100
              </GlassCapsule>
              <GlassCapsule size="compact" leadingSymbol="timer">
                1/125
              </GlassCapsule>
            </View>
            <GlassSegmentedControl
              options={rates}
              value={rate}
              onValueChange={setRate}
              accessibilityLabel="Frames per second"
            />
          </GlassPanel>
        </ScrollView>
      </SafeAreaView>
      <GlassFloatingPanel
        material={material}
        visible={open}
        onDismiss={() => setOpen(false)}
        header={
          <Text accessibilityRole="header" style={styles.heading}>
            Filters
          </Text>
        }
      >
        <View style={styles.values}>
          {filters.map((item) => (
            <GlassSelectableButton
              key={item}
              label={item}
              selected={filter === item}
              onPress={() => setFilter(item)}
            />
          ))}
        </View>
      </GlassFloatingPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background.screen },
  light: { backgroundColor: colors.text.primary },
  safe: { flex: 1, margin: spacing[12] },
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: spacing[16],
    paddingVertical: spacing[16],
  },
  zoom: { paddingHorizontal: spacing[4], paddingVertical: spacing[4] },
  heading: { ...typography.sectionTitle, color: colors.text.primary },
  values: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[4] },
});
