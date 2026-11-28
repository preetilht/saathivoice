import { useA11y, type FontScale, type SpeechRate } from '../a11y';
import type { VoiceLang } from '../hooks/useVoiceLoop';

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
      <div className="seg">
        {options.map((o) => (
          <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function AccessibilityBar() {
  const { settings, update } = useA11y();
  return (
    <div className="a11y" id="a11y-drawer" role="region" aria-label="Accessibility settings">
      <Segmented<FontScale>
        legend="Text size"
        value={settings.fontScale}
        onChange={(fontScale) => update({ fontScale })}
        options={[
          { value: 'normal', label: 'Normal' },
          { value: 'large', label: 'Large' },
          { value: 'xl', label: 'Extra Large' },
        ]}
      />
      <Segmented<boolean>
        legend="Contrast"
        value={settings.highContrast}
        onChange={(highContrast) => update({ highContrast })}
        options={[
          { value: false, label: 'Calm warm' },
          { value: true, label: 'Max contrast' },
        ]}
      />
      <Segmented<SpeechRate>
        legend="Voice speed"
        value={settings.rate}
        onChange={(rate) => update({ rate })}
        options={[
          { value: 0.75, label: 'Slow & clear' },
          { value: 0.9, label: 'Balanced' },
          { value: 1, label: 'Standard' },
        ]}
      />
      <Segmented<VoiceLang>
        legend="Speech language"
        value={settings.lang}
        onChange={(lang) => update({ lang })}
        options={[
          { value: 'hi-IN', label: 'हिन्दी Hindi' },
          { value: 'mr-IN', label: 'मराठी Marathi' },
        ]}
      />
      <p className="small muted" style={{ margin: 0, alignSelf: 'end' }}>
        Saathi understands Hindi, Marathi, Hinglish and Devanagari whichever language you pick. This setting only changes the listening and speaking voice.
      </p>
    </div>
  );
}
