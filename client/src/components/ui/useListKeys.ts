import type { KeyboardEvent } from 'react';

interface ListKeys<T> {
  items: T[];
  isDisabled: (item: T) => boolean;
  active: number;
  setActive: (i: number) => void;
  onSelect: (item: T) => void;
  onClose: (refocus: boolean) => void;
}

/**
 * Keyboard model for a combobox input driving a listbox (WAI-ARIA APG):
 * ↓/↑ move through enabled options (wrapping), Home/End jump, Enter selects,
 * Esc closes and returns focus to the trigger, Tab closes and lets focus move on.
 */
export function useListKeys<T>({ items, isDisabled, active, setActive, onSelect, onClose }: ListKeys<T>) {
  const enabled = items.map((it, i) => (isDisabled(it) ? -1 : i)).filter((i) => i >= 0);

  const move = (dir: 1 | -1) => {
    if (!enabled.length) return;
    const pos = enabled.indexOf(active);
    setActive(enabled[pos < 0 ? 0 : (pos + dir + enabled.length) % enabled.length]);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const handled: Record<string, () => void> = {
      ArrowDown: () => move(1),
      ArrowUp: () => move(-1),
      Home: () => enabled.length && setActive(enabled[0]),
      End: () => enabled.length && setActive(enabled[enabled.length - 1]),
      Enter: () => items[active] && onSelect(items[active]),
      Escape: () => onClose(true),
    };
    if (e.key === 'Tab') return onClose(false);
    const fn = handled[e.key];
    if (!fn) return;
    e.preventDefault();
    fn();
  };

  return { enabled, onKeyDown };
}
