import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import {
  GlassButton,
  GlassButtonRow,
  GlassIconButton,
  GlassSelectableButton,
  GlassToggleButton,
} from '@/components/glass/GlassButtons';
import { Screen } from '@/components/ui/Screen';
import { colors, radius, sizes, spacing, typography } from '@/theme';

// Metro requires a static local asset reference.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const landscape = require('./fronalpstock.jpg');
const scenes = ['Dark', 'Light', 'Photo'] as const;
const filters = ['Original', 'Mono', 'Warm'] as const;

export default function ButtonShowcase() {
  const [scene, setScene] = useState<(typeof scenes)[number]>('Photo');
  const [fallback, setFallback] = useState(false);
  const [flash, setFlash] = useState(false);
  const [grid, setGrid] = useState(true);
  const [front, setFront] = useState(false);
  const [timer, setTimer] = useState(0);
  const [exposure, setExposure] = useState(0);
  const [filter, setFilter] = useState<(typeof filters)[number]>('Mono');
  const [result, setResult] = useState({ count: 0, message: 'Ready' });
  function report(message: string) {
    setResult((last) => ({ count: last.count + 1, message }));
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.text, typography.screenTitle]}>
          Glass buttons
        </Text>
        <View style={styles.options}>
          {scenes.map((name) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: name === scene }}
              style={styles.option}
              onPress={() => setScene(name)}
            >
              <Text style={[typography.control, styles.text, name === scene && styles.selected]}>
                {name}
              </Text>
            </Pressable>
          ))}
          <Text style={[typography.control, styles.text]}>Fallback</Text>
          <Switch
            accessibilityLabel="Force fallback"
            value={fallback}
            onValueChange={setFallback}
          />
        </View>
        <View style={[styles.stage, scene === 'Light' && styles.light]}>
          {scene === 'Photo' && (
            <Image
              accessible={false}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              source={landscape}
            />
          )}
          <GlassButtonRow fallback={fallback}>
            <GlassToggleButton
              size="small"
              symbol={flash ? 'bolt.fill' : 'bolt.slash.fill'}
              accessibilityLabel="Flash"
              testID="flash"
              selected={flash}
              onValueChange={(v) => {
                setFlash(v);
                report(v ? 'Flash on' : 'Flash off');
              }}
            />
            <GlassIconButton
              symbol="gearshape"
              accessibilityLabel="Settings"
              accessibilityHint="Registers a settings press"
              onPress={() => report('Settings')}
            />
            <GlassIconButton
              size="large"
              symbol="arrow.triangle.2.circlepath.camera"
              accessibilityLabel="Rotate camera"
              onPress={() => {
                setFront(!front);
                report(front ? 'Rear camera' : 'Front camera');
              }}
            />
            <GlassToggleButton
              symbol="grid"
              accessibilityLabel="Grid"
              selected={grid}
              onValueChange={(v) => {
                setGrid(v);
                report(v ? 'Grid on' : 'Grid off');
              }}
            />
          </GlassButtonRow>
          <GlassButtonRow fallback={fallback}>
            <GlassButton
              label={timer ? timer + ' s' : 'Timer'}
              symbol="timer"
              size="small"
              onPress={() => {
                const next = timer === 0 ? 3 : timer === 3 ? 10 : 0;
                setTimer(next);
                report(next ? 'Timer ' + next + ' s' : 'Timer off');
              }}
            />
            <GlassButton
              label="Exposure"
              variant="prominent"
              onPress={() => {
                const next = exposure >= 2 ? -2 : exposure + 0.5;
                setExposure(next);
                report('EV ' + next.toFixed(1));
              }}
            />
          </GlassButtonRow>
          <GlassButtonRow fallback={fallback}>
            {filters.map((name) => (
              <GlassSelectableButton
                key={name}
                label={name}
                selected={filter === name}
                onPress={() => {
                  setFilter(name);
                  report(name);
                }}
              />
            ))}
          </GlassButtonRow>
          <GlassButtonRow fallback={fallback}>
            <GlassIconButton
              symbol="lock.fill"
              variant="disabled"
              testID="disabled"
              accessibilityLabel="Locked"
              onPress={() => report('Unexpected disabled action')}
            />
            <GlassButton
              variant="destructive"
              label="Reset"
              onPress={() => {
                setFlash(false);
                setGrid(true);
                setFront(false);
                setTimer(0);
                setExposure(0);
                setFilter('Mono');
                report('Reset');
              }}
            />
          </GlassButtonRow>
        </View>
        <Text style={[styles.text, typography.cameraValue]}>
          {result.count} · {result.message}
        </Text>
        <Text style={[typography.metadata, styles.credit]}>
          Fronalpstock · Hannes Röst · CC BY-SA 3.0
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: sizes.screenHorizontalPadding, gap: spacing[16] },
  text: { color: colors.text.primary },
  credit: { color: colors.text.secondary },
  selected: { color: colors.control.active },
  options: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[8] },
  option: {
    minWidth: sizes.minimumTarget,
    minHeight: sizes.minimumTarget,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stage: {
    backgroundColor: colors.background.viewfinder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[24],
    paddingVertical: spacing[48],
    borderRadius: radius[20],
    overflow: 'hidden',
  },
  light: { backgroundColor: colors.text.primary },
});
