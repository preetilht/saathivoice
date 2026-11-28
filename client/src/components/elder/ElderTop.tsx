import { useEffect, useState } from 'react';
import { LANGUAGE_OPTIONS, type VoiceLang } from '../../i18n';
import { Combobox } from '../ui/Combobox';

/** Splits "12:34 am" into the digits and the day period so the period can be set smaller. */
function clockParts(now: Date, lang: string) {
  const parts = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).formatToParts(now);
  const period = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  const time = parts
    .filter((p) => p.type !== 'dayPeriod')
    .map((p) => p.value)
    .join('')
    .trim();
  return { time, period: period.toUpperCase() };
}

/**
 * Large clock and date in the elder's own language, with the language picker on the same row.
 * Knowing the time and day is basic orientation for older people living alone.
 */
export function ElderTop({ lang, onLang, label, searchPlaceholder }: { lang: VoiceLang; onLang: (l: VoiceLang) => void; label: string; searchPlaceholder: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  const { time, period } = clockParts(now, lang);
  const date = now.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="elder-top">
      <div className="clock">
        <div className="clock-time">
          {time}
          {period && <span className="clock-period">{period}</span>}
        </div>
        <div className="clock-date">{date}</div>
      </div>
      <Combobox
        value={lang}
        options={LANGUAGE_OPTIONS}
        onChange={(v) => onLang(v as VoiceLang)}
        label={label}
        icon="globe"
        searchPlaceholder={searchPlaceholder}
        emptyText="—"
      />
    </div>
  );
}
