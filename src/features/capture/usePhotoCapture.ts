import { File } from 'expo-file-system';
import { Asset, getPermissionsAsync, requestPermissionsAsync } from 'expo-media-library';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

type PendingPhoto = { uri: string; original?: string; reason: 'permission' | 'save' };

function removeTemporaryPhoto(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // iOS can purge the temporary directory independently of the Photos asset.
    if (__DEV__) console.warn('Could not remove temporary capture.');
  }
}

async function canAddPhotos() {
  const permission = await getPermissionsAsync(true);
  if (permission.granted || !permission.canAskAgain) return permission.granted;
  return (await requestPermissionsAsync(true)).granted;
}

export function usePhotoCapture() {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingPhoto>();
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 1500);
    return () => clearTimeout(timer);
  }, [saved]);

  async function save(file?: string, original?: string) {
    // Block a second shutter event even before React renders the disabled control.
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setSaved(false);
    let uri = pending?.uri ?? file;
    original = pending?.original ?? original;
    try {
      if (!uri) return;
      if (!(await canAddPhotos())) {
        setPending({ uri, original, reason: 'permission' });
        return;
      }
      if (original) {
        await Asset.create(uri);
        removeTemporaryPhoto(uri);
        uri = original;
        original = undefined;
      }
      await Asset.create(uri);
      setPending(undefined);
      setSaved(true);
      removeTemporaryPhoto(uri);
    } catch {
      if (uri) {
        setPending({ uri, original, reason: 'save' });
      } else {
        Alert.alert('Could not take photo', 'Check available storage and try again.');
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function discard() {
    if (!pending || inFlight.current) return;
    removeTemporaryPhoto(pending.uri);
    if (pending.original) removeTemporaryPhoto(pending.original);
    setPending(undefined);
  }

  return { busy, saved, pending, save, discard };
}
