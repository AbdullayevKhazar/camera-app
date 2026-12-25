import { Alert, Linking } from 'react-native';

export async function openSettings() {
  try {
    await Linking.openSettings();
  } catch {
    Alert.alert('Open Settings manually', 'Find this app in Settings to change its permissions.');
  }
}
