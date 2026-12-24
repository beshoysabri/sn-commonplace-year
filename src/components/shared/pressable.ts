/**
 * For something to press that holds more than words, such as a whole quote:
 * the keyboard reaches it, and Enter and Space press it. Keys pressed on a
 * button inside it belong to that button.
 */
export function pressable(onPress: () => void) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      onPress();
    },
  };
}
