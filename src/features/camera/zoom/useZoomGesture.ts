import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, type GestureResponderEvent } from 'react-native';
import { dialUpdates } from '@/components/controls/dialUpdates';
import { motion } from '@/theme';
import { zoomDrag, positionOf, type ZoomRange, type ZoomSource } from './zoom';

type Touch = {
  x: number;
  y: number;
  lastX: number;
  target: number;
  timer?: ReturnType<typeof setTimeout>;
  updates?: ReturnType<typeof zoomDrag>;
};

export function useZoomGesture(
  source: ZoomSource,
  range: ZoomRange,
  enabled: boolean,
  read: () => number,
  send: (value: number) => void | Promise<void>,
  select: (target: number) => void,
  diameter: number,
) {
  const touch = useRef<Touch | null>(null);
  const [open, setOpen] = useState(false);
  const [position] = useState(
    () => new Animated.Value(positionOf(range, read()), { useNativeDriver: true }),
  );
  const [identity, setIdentity] = useState({ range, enabled, diameter, read });
  if (
    identity.range !== range ||
    identity.enabled !== enabled ||
    identity.diameter !== diameter ||
    identity.read !== read
  ) {
    setIdentity({ range, enabled, diameter, read });
    setOpen(false);
  }

  // A capability change invalidates the old command destination. Never
  // flush its trailing sample into a replacement camera or format.
  useLayoutEffect(() => {
    function cancel() {
      clearTimeout(touch.current?.timer);
      touch.current?.updates?.cancel();
      touch.current = null;
    }
    const unsubscribe = source.subscribe((origin) => {
      if (!touch.current || (origin !== 'pinch' && origin !== 'reset')) return;
      cancel();
      position.setValue(positionOf(range, read()));
      setOpen(false);
    });
    return () => {
      unsubscribe();
      cancel();
    };
  }, [source, position, range, enabled, read, diameter]);

  function begin(event: GestureResponderEvent, target: number) {
    const { pageX: x, pageY: y } = event.nativeEvent;
    if (!enabled || touch.current) return;
    const gesture: Touch = { x, y, lastX: x, target };
    touch.current = gesture;
    gesture.timer = setTimeout(() => {
      if (touch.current !== gesture) return;
      const initial = read();
      if (source.isRamping?.()) void send(initial);
      position.setValue(positionOf(range, initial));
      gesture.updates = zoomDrag(
        range,
        initial,
        gesture.lastX,
        diameter,
        dialUpdates(initial, send),
        (next) => position.setValue(next),
      );
      setOpen(true);
    }, motion.duration.extended);
  }

  function move(event: GestureResponderEvent) {
    const gesture = touch.current;
    if (!gesture) return;
    const { pageX: x, pageY: y, touches } = event.nativeEvent;
    if (touches.length > 1) return end();
    if (!Number.isFinite(x)) return;
    if (!gesture.updates) {
      gesture.lastX = x;
      if (Math.hypot(x - gesture.x, y - gesture.y) > 10) end();
      return;
    }
    gesture.updates.move(x);
  }

  function end(event?: GestureResponderEvent) {
    const gesture = touch.current;
    if (!gesture) return;
    clearTimeout(gesture.timer);
    touch.current = null;
    if (gesture.updates) {
      gesture.updates.finish(event?.nativeEvent.pageX);
      setOpen(false);
    } else if (
      event &&
      Math.hypot(event.nativeEvent.pageX - gesture.x, event.nativeEvent.pageY - gesture.y) <= 10
    ) {
      select(gesture.target);
    }
  }
  function responders(target: number) {
    return {
      onStartShouldSetResponder: () => enabled,
      onResponderGrant: (event: GestureResponderEvent) => begin(event, target),
      onResponderStart: (event: GestureResponderEvent) => {
        if (event.nativeEvent.touches.length > 1) end();
      },
      onResponderMove: move,
      onResponderTerminationRequest: () => !touch.current?.updates,
      onResponderRelease: end,
      onResponderTerminate: () => end(),
    };
  }
  return { open, position, responders };
}
