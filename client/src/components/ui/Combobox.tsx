import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { useListKeys } from './useListKeys';

export interface ComboOption<V extends string> {
  value: V;
  /** Primary label, in its own script ("ಕನ್ನಡ"). */
  label: string;
  /** Secondary label ("Kannada"). */
  hint?: string;
  /** Extra words that should match a search ("kn", "karnataka"). */
  keywords?: string[];
  disabled?: boolean;
  /** Shown on the right for disabled options, e.g. "Coming soon". */
  badge?: string;
}

interface Props<V extends string> {
  value: V;
  options: ComboOption<V>[];
  onChange: (value: V) => void;
  /** Accessible name for the control ("Language"). */
  label: string;
  searchPlaceholder?: string;
  icon?: IconName;
  emptyText?: string;
  align?: 'start' | 'end';
}

const norm = (s: string) => s.normalize('NFC').toLowerCase().trim();

/**
 * Searchable single-select, following the WAI-ARIA APG "combobox with listbox popup":
 * a trigger button opens a popover holding a text input (role=combobox) that filters a
 * listbox. Focus stays in the input; the active option is conveyed with aria-activedescendant.
 * Keys: ↓/↑ move, Home/End jump, Enter selects, Esc closes and returns focus to the trigger.
 */
export function Combobox<V extends string>({ value, options, onChange, label, searchPlaceholder = 'Search…', icon, emptyText = 'No matches', align = 'end' }: Props<V>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = norm(query);
    if (!q) return options;
    return options.filter((o) => [o.label, o.hint ?? '', o.value, ...(o.keywords ?? [])].some((s) => norm(s).includes(q)));
  }, [options, query]);

  const close = (refocus = true) => {
    setOpen(false);
    setQuery('');
    if (refocus) triggerRef.current?.focus();
  };

  const choose = (o: ComboOption<V>) => {
    if (o.disabled) return;
    onChange(o.value);
    close();
  };

  const { enabled: enabledIdx, onKeyDown: onInputKey } = useListKeys({
    items: filtered,
    isDisabled: (o) => !!o.disabled,
    active,
    setActive,
    onSelect: choose,
    onClose: close,
  });

  // Open: focus the search box and start on the current value.
  useEffect(() => {
    if (!open) return;
    const start = filtered.findIndex((o) => o.value === value);
    setActive(start >= 0 ? start : enabledIdx[0] ?? 0);
    inputRef.current?.focus();
  }, [open]);

  // Filtering: keep the active option on the first selectable match.
  useEffect(() => {
    if (open) setActive(enabledIdx[0] ?? 0);
  }, [query]);

  // Keep the active option scrolled into view.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  // Click outside closes without stealing focus from wherever the user clicked.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const listId = `${id}-list`;
  const optId = (i: number) => `${id}-opt-${i}`;

  return (
    <div className="combo" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="combo-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${selected?.label ?? ''}${selected?.hint ? ` (${selected.hint})` : ''}`}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {icon && <Icon name={icon} />}
        <span className="combo-value">{selected?.label}</span>
        <Icon name="chevronDown" className="icon combo-chevron" />
      </button>

      {open && (
        <div className="combo-pop" data-align={align}>
          <div className="combo-search">
            <Icon name="search" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label={`Search ${label.toLowerCase()}`}
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={filtered[active] ? optId(active) : undefined}
              placeholder={searchPlaceholder}
              value={query}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKey}
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="combo-list">
            {filtered.map((o, i) => {
              const isSel = o.value === value;
              return (
                <li
                  key={o.value}
                  id={optId(i)}
                  data-index={i}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={o.disabled || undefined}
                  data-active={i === active || undefined}
                  className="combo-option"
                  onPointerMove={() => !o.disabled && setActive(i)}
                  // Prevent the input from blurring before the click lands.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                >
                  <span className="combo-label">{o.label}</span>
                  {o.hint && o.hint !== o.label && <span className="combo-hint">{o.hint}</span>}
                  {o.badge && <span className="combo-badge">{o.badge}</span>}
                  {isSel && <Icon name="check" className="icon combo-check" />}
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="combo-empty" role="presentation">
                {emptyText}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
