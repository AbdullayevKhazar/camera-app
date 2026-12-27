import { Button, Host, HStack, Picker, Slider, Text, VStack } from '@expo/ui/swift-ui';
import { buttonStyle, controlSize, frame, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { GlassContainer } from 'expo-glass-effect';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { GlassSurface } from '@/components/glass/GlassSurface';
import { useGlassCapabilities } from '@/components/glass/useGlassCapabilities';
import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { colors, spacing } from '@/theme/tokens';

const minimum = frame({ minWidth: 44, minHeight: 44 });

export default function NativeUIExample() {
  const { material, reduceTransparency, reduceMotion } = useGlassCapabilities();
  const [mode, setMode] = useState<'auto' | 'fallback'>('auto');
  const sample = useRef(0);
  const [applied, setApplied] = useState<number | null>(null);
  const surface = mode === 'fallback' && material === 'glass' ? 'translucent' : material;
  const glass = surface === 'glass';
  const Group = glass ? GlassContainer : View;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="body" accessibilityRole="header">
          Native UI check
        </AppText>
        <Group style={styles.row}>
          <GlassSurface material={surface} style={styles.sample}>
            <SymbolView name="camera.fill" size={18} tintColor={colors.primary} />
            <AppText variant="control">{surface}</AppText>
          </GlassSurface>
          <GlassSurface material={surface} style={styles.sample}>
            <AppText variant="control">{applied === null ? 'No value' : applied + '%'}</AppText>
          </GlassSurface>
        </Group>
        <AppText variant="label" tone="secondary">
          Reduce Transparency {reduceTransparency ? 'on' : 'off'} · Reduce Motion{' '}
          {reduceMotion ? 'on' : 'off'}
        </AppText>
        <Host matchContents={{ vertical: true }} colorScheme="dark">
          <VStack spacing={spacing.md}>
            <Picker
              label="Material"
              selection={mode}
              onSelectionChange={setMode}
              modifiers={[pickerStyle('segmented'), minimum]}
            >
              <Text modifiers={[tag('auto')]}>Automatic</Text>
              <Text modifiers={[tag('fallback')]}>Fallback</Text>
            </Picker>
            <Slider
              min={0}
              max={100}
              step={1}
              label={<Text>Sample value</Text>}
              modifiers={[minimum]}
              onValueChange={(value) => {
                sample.current = value;
              }}
            />
            <HStack spacing={spacing.md}>
              <Button
                label="Clear"
                systemImage="xmark"
                onPress={() => setApplied(null)}
                modifiers={[
                  buttonStyle(glass ? 'glass' : 'bordered'),
                  controlSize('large'),
                  minimum,
                ]}
              />
              <Button
                label="Apply"
                systemImage="checkmark"
                onPress={() => setApplied(sample.current)}
                modifiers={[
                  buttonStyle(glass ? 'glassProminent' : 'borderedProminent'),
                  controlSize('large'),
                  minimum,
                ]}
              />
            </HStack>
          </VStack>
        </Host>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  sample: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});
