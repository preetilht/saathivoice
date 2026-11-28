import { useA11y, type FontScale, type SpeechRate } from '../a11y';
import { LANGUAGE_OPTIONS, type VoiceLang } from '../i18n';
import { Combobox } from './ui/Combobox';

interface SegProps<T extends string | number | boolean> {
  legend: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}

function Segmented<T extends string | number | boolean>({ legend, value, options, onChange }: SegProps<T>) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="seg seg-block">
        {options.map((o) => (
          <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Display and voice settings. Persisted per device, so a bedside phone keeps its setup. */
export function AccessibilityBar() {
  const { settings, update } = useA11y();
  return (
    <div className="drawer" id="settings-drawer" role="region" aria-label="Display and voice settings">
      <Segmented<FontScale>
        legend="Text size"
        value={settings.fontScale}
        onChange={(fontScale) => update({ fontScale })}
        options={[
          { value: 'normal', label: 'A' },
          { value: 'large', label: 'A+' },
          { value: 'xl', label: 'A++' },
        ]}
      />
      <Segmented<boolean>
        legend="Contrast"
        value={settings.highContrast}
        onChange={(highContrast) => update({ highContrast })}
        options={[
          { value: false, label: 'Calm' },
          { value: true, label: 'High contrast' },
        ]}
      />
      <Segmented<SpeechRate>
        legend="Voice speed"
        value={settings.rate}
        onChange={(rate) => update({ rate })}
        options={[
          { value: 0.75, label: 'Slow' },
          { value: 0.9, label: 'Balanced' },
          { value: 1, label: 'Normal' },
        ]}
      />
      <fieldset>
        <legend>Elder language</legend>
        <Combobox
          value={settings.lang}
          options={LANGUAGE_OPTIONS}
          onChange={(v) => update({ lang: v as VoiceLang })}
          label="Elder language"
          icon="globe"
          align="start"
          searchPlaceholder="Search languages…"
        />
      </fieldset>
    </div>
  );
}
