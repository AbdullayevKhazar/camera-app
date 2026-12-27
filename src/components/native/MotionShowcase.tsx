import { Host, Slider, Text as NativeText } from '@expo/ui/swift-ui';
import { frame } from '@expo/ui/swift-ui/modifiers';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Animated, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { GlassButton, GlassIconButton, GlassToggleButton } from '@/components/glass/GlassButtons';
import { GlassSegmentedControl } from '@/components/glass/GlassSegmentedControl';
import { GlassFloatingPanel, GlassPanel } from '@/components/glass/GlassSurfaces';
import { ReduceMotion, useMotionPreference } from '@/components/glass/useGlassCapabilities';
import { useIconReplacement } from '@/components/motion/useMotion';
import { AnimatedValueText } from '@/components/ui/AnimatedValueText';
import { Screen } from '@/components/ui/Screen';
import { colors, sizes, spacing, typography } from '@/theme';
import { haptics } from '@/utilities/haptics';

const kinds = ['selection', 'light', 'medium', 'success', 'warning', 'error'] as const;
const options = [
  { value: 'auto', label: 'AUTO' },
  { value: 'manual', label: 'MANUAL' },
];

function ValueExample() {
  const [value, setValue] = useState(400);
  const [continuous, setContinuous] = useState(false);
  return (
    <GlassPanel>
      <View style={styles.row}>
        <GlassIconButton
          symbol="minus"
          accessibilityLabel="Decrease ISO"
          disabled={value <= 100}
          onPress={() => setValue(Math.max(100, value - 100))}
        />
        <AnimatedValueText
          value={value}
          text={'ISO ' + value}
          reserve="ISO 12800"
          continuous={continuous}
        />
        <GlassIconButton
          symbol="plus"
          accessibilityLabel="Increase ISO"
          disabled={value >= 12800}
          onPress={() => setValue(Math.min(12800, value + 100))}
        />
      </View>
      <Host matchContents={{ vertical: true }} colorScheme="dark">
        <Slider
          label={<NativeText>ISO</NativeText>}
          min={100}
          max={12800}
          step={100}
          value={value}
          onEditingChanged={setContinuous}
          onValueChange={setValue}
          modifiers={[frame({ minHeight: sizes.minimumTarget })]}
        />
      </Host>
    </GlassPanel>
  );
}

function ControlExample() {
  const [flash, setFlash] = useState(false);
  const [mode, setMode] = useState('auto');
  const symbol = flash ? 'bolt.fill' : 'bolt.slash';
  const icon = useIconReplacement(symbol);
  return (
    <GlassPanel>
      <View style={styles.row}>
        <Animated.View style={icon} pointerEvents="none" accessibilityElementsHidden>
          <SymbolView
            name={symbol}
            size={sizes.icon.standard}
            tintColor={flash ? colors.control.active : colors.icon.primary}
          />
        </Animated.View>
        <GlassToggleButton label="Flash" selected={flash} onValueChange={setFlash} />
      </View>
      <GlassSegmentedControl
        options={options}
        value={mode}
        onValueChange={setMode}
        accessibilityLabel="Adjustment mode"
      />
    </GlassPanel>
  );
}

export default function MotionShowcase() {
  const system = useMotionPreference();
  const [reduced, setReduced] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <ReduceMotion.Provider value={reduced}>
      <Screen>
        <ScrollView contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>
            Motion and haptics
          </Text>
          <View style={styles.row}>
            <Text style={styles.label}>Reduce Motion</Text>
            <Switch
              accessibilityLabel="Reduce Motion"
              value={system || reduced}
              disabled={system}
              onValueChange={setReduced}
            />
          </View>
          <GlassButton
            label={open ? 'Close panel' : 'Open panel'}
            onPress={() => setOpen((current) => !current)}
          />
          <ControlExample />
          <ValueExample />
          <GlassPanel
            header={
              <Text accessibilityRole="header" style={styles.label}>
                Test feedback
              </Text>
            }
          >
            <View style={styles.row}>
              {kinds.map((kind) => (
                <GlassButton key={kind} label={kind} onPress={haptics[kind]} />
              ))}
            </View>
          </GlassPanel>
        </ScrollView>
      </Screen>
      <GlassFloatingPanel
        visible={open}
        onDismiss={() => setOpen(false)}
        header={<Text style={styles.label}>Panel motion</Text>}
      >
        <Text style={styles.body}>Close and reopen quickly to test interruption.</Text>
      </GlassFloatingPanel>
    </ReduceMotion.Provider>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing[16], gap: spacing[16] },
  title: { ...typography.screenTitle, color: colors.text.primary },
  label: { ...typography.sectionTitle, color: colors.text.primary },
  body: { ...typography.body, color: colors.text.secondary, flexShrink: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing[12],
  },
});
