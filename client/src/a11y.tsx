import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LANGS, type VoiceLang } from './i18n';

export type FontScale = 'normal' | 'large' | 'xl';
export type SpeechRate = 0.75 | 0.9 | 1;

export interface A11ySettings {
  fontScale: FontScale;
  highContrast: boolean;
  rate: SpeechRate;
  lang: VoiceLang;
}

export const FONT_BASE: Record<FontScale, number> = { normal: 18, large: 22, xl: 26 };
const DEFAULTS: A11ySettings = { fontScale: 'normal', highContrast: false, rate: 0.75, lang: 'hi-IN' };
const KEY = 'saathivoice.a11y.v1';

function load(): A11ySettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<A11ySettings>;
    return {
      fontScale: parsed.fontScale && parsed.fontScale in FONT_BASE ? parsed.fontScale : DEFAULTS.fontScale,
      highContrast: typeof parsed.highContrast === 'boolean' ? parsed.highContrast : DEFAULTS.highContrast,
      rate: parsed.rate === 0.75 || parsed.rate === 0.9 || parsed.rate === 1 ? parsed.rate : DEFAULTS.rate,
      lang: LANGS.some((l) => l.code === parsed.lang) ? (parsed.lang as VoiceLang) : 'hi-IN',
    };
  } catch {
    return DEFAULTS; // private mode, or storage blocked
  }
}

interface Ctx {
  settings: A11ySettings;
  update: (patch: Partial<A11ySettings>) => void;
}
const A11yContext = createContext<Ctx | null>(null);

export function A11yProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<A11ySettings>(load);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--font-base', `${FONT_BASE[settings.fontScale]}px`);
    root.dataset.contrast = settings.highContrast ? 'high' : 'calm';
    root.lang = settings.lang.slice(0, 2);
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      /* non-fatal */
    }
  }, [settings]);

  const value = useMemo<Ctx>(() => ({ settings, update: (patch) => setSettings((s) => ({ ...s, ...patch })) }), [settings]);
  return <A11yContext.Provider value={value}>{children}</A11yContext.Provider>;
}

export function useA11y(): Ctx {
  const ctx = useContext(A11yContext);
  if (!ctx) throw new Error('useA11y must be used inside <A11yProvider>');
  return ctx;
}
