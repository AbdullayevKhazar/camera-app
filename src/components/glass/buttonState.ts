export type ButtonVariant = 'default' | 'selected' | 'prominent' | 'disabled' | 'destructive';
export type ButtonSize = 'small' | 'medium' | 'large';

export type ButtonAction =
  | { onPress: () => void; onValueChange?: never; selected?: boolean }
  | { onValueChange: (selected: boolean) => void; onPress?: never; selected: boolean };

export function buttonState(props: ButtonAction & { variant?: ButtonVariant; disabled?: boolean }) {
  const variant = props.variant ?? 'default';
  const selected = props.selected ?? variant === 'selected';
  const disabled = props.disabled === true || variant === 'disabled';
  return {
    selected,
    disabled,
    toggle: !!props.onValueChange,
    selectable: props.selected !== undefined || variant === 'selected',
    prominent: !disabled && (selected || variant === 'prominent'),
    destructive: variant === 'destructive',
    press() {
      if (disabled) return;
      if (props.onValueChange) props.onValueChange(!selected);
      else props.onPress();
    },
  };
}
