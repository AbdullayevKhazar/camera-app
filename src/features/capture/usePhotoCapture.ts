import { requireNativeModule } from 'expo';
import { getPermissionsAsync, requestPermissionsAsync } from 'expo-media-library';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createSaveQueue, type Inbox } from './saveQueue';

async function canAddPhotos() {
  const permission = await getPermissionsAsync(true);
  if (permission.granted || !permission.canAskAgain) return permission.granted;
  return (await requestPermissionsAsync(true)).granted;
}

const queue = createSaveQueue(requireNativeModule<Inbox>('FrameEngine'), canAddPhotos);

export function usePhotoCapture() {
  const { busy, pending, lastSaved, thumbnail } = useSyncExternalStore(queue.subscribe, queue.read);
  const [acknowledged, acknowledge] = useState(lastSaved);
  useEffect(() => {
    void queue.restore();
  }, []);
  useEffect(() => {
    if (!lastSaved || lastSaved === acknowledged) return;
    const timer = setTimeout(() => acknowledge(lastSaved), 1500);
    return () => clearTimeout(timer);
  }, [lastSaved, acknowledged]);

  return {
    busy,
    pending,
    lastSaved,
    thumbnail,
    saved: !busy && !pending && lastSaved !== acknowledged,
    save: queue.save,
    retry: () => void queue.retry(pending),
    discard: () => void queue.discard(pending),
  };
}
