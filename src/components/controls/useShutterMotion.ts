import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { motion, shutter } from '@/theme';
import { playTransition } from '../motion/transitions';
import { shutterGeometry, type shutterState } from './shutterState';

const native = { useNativeDriver: true, isInteraction: false } as const;
const geometry = shutterGeometry(shutter);
const release = { ...native, ...motion.spring.buttonRelease, toValue: 1 };

function useChannel(target: number, reduced: boolean, kind: 'shape' | 'color' | 'opacity') {
  const [value] = useState(() => new Animated.Value(target));
  const previous = useRef(target);
  useLayoutEffect(() => {
    const changed = previous.current !== target;
    previous.current = target;
    if (reduced || !changed) {
      value.setValue(target);
      return;
    }
    return playTransition(
      kind === 'shape'
        ? Animated.spring(value, { ...native, ...motion.spring.responsive, toValue: target })
        : Animated.timing(value, {
            ...native,
            toValue: target,
            duration: kind === 'color' ? shutter.colorDuration : motion.duration.instant,
          }),
    );
  }, [target, reduced, kind, value]);
  return value;
}

export function useShutterMotion(state: ReturnType<typeof shutterState>, reduced: boolean) {
  const color = useChannel(Number(state.red), reduced, 'color');
  const shape = useChannel(Number(state.square), reduced, 'shape');
  const opacity = useChannel(state.opacity, reduced, 'opacity');
  const [press] = useState(() => new Animated.Value(1));
  const [pulse] = useState(() => new Animated.Value(1));

  const held = useRef(false);
  useLayoutEffect(() => () => press.stopAnimation(), [press]);
  useLayoutEffect(() => {
    if (reduced) press.setValue(1);
    else if (held.current) Animated.spring(press, release).start();
    held.current = false;
  }, [press, reduced, state.action, state.blocked]);
  useLayoutEffect(() => {
    pulse.setValue(1);
    return () => pulse.stopAnimation();
  }, [pulse, reduced, state.action]);

  const style = useMemo(() => {
    const scale = shape.interpolate({
      inputRange: [0, 1],
      outputRange: [1, geometry.scale],
      extrapolate: 'clamp',
    });
    return {
      backgroundColor: color.interpolate({
        inputRange: [0, 1],
        outputRange: [shutter.white, shutter.red],
        extrapolate: 'clamp',
      }),
      borderRadius: shape.interpolate({
        inputRange: [0, 1],
        outputRange: [geometry.circleRadius, geometry.squareRadius],
        extrapolate: 'clamp',
      }),
      opacity,
      transform: [{ scale: Animated.multiply(scale, Animated.multiply(press, pulse)) }],
    };
  }, [shape, color, opacity, press, pulse]);

  return {
    style,
    onPressIn() {
      if (reduced || state.blocked) return;
      held.current = true;
      Animated.timing(press, {
        ...native,
        toValue: shutter.pressScale,
        duration: motion.duration.instant,
        easing: Easing.out(Easing.cubic),
      }).start();
    },
    onPressOut() {
      if (!held.current) return;
      held.current = false;
      Animated.spring(press, release).start();
    },
    photoPulse() {
      if (reduced) return;
      pulse.setValue(shutter.pressScale);
      Animated.spring(pulse, release).start();
    },
  };
}
