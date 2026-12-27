import * as ExpoHaptics from 'expo-haptics';
import { AppState, Platform } from 'react-native';
import { createHaptics, type Feedback } from './hapticFeedback';

export { cameraFeedback } from './hapticFeedback';

const feedback = {
  selection: () => ExpoHaptics.selectionAsync(),
  light: () => ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light),
  medium: () => ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium),
  success: () => ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success),
  warning: () => ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning),
  error: () => ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Error),
} satisfies Record<Feedback, () => Promise<void>>;

// Configure with the current user preference and microphone state before
// camera use. Leave iOS suppression in place, including during camera use.
export const haptics = createHaptics(
  (kind) => feedback[kind](),
  () => Platform.OS === 'ios' && AppState.currentState === 'active',
);
