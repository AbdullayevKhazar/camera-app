import { useCameraPermission } from 'react-native-vision-camera';

import { EntryScreen } from '@/features/entry/EntryScreen';
import { CameraScreen } from './CameraScreen';

export default function CameraRoot() {
  const permission = useCameraPermission();
  return permission.hasPermission ? <CameraScreen /> : <EntryScreen permission={permission} />;
}
