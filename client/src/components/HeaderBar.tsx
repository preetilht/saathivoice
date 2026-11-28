import type { MouseEvent } from 'react';
import type { Route } from '../App';
import type { SocketStatus } from '../hooks/useSaathiSocket';
import type { HealthReport } from '../types';

interface Props {
  route: Route;
  navigate: (r: Route) => void;
  health: HealthReport | null;
  status: SocketStatus;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
}

const LINKS: Array<{ to: Route; label: string }> = [
  { to: '/', label: 'Judge View (all 3)' },
  { to: '/elder', label: 'Elder' },
  { to: '/caretaker', label: 'Caretaker' },
  { to: '/caregiver', label: 'Family' },
];

export function HeaderBar({ route, navigate, health, status, drawerOpen, onToggleDrawer }: Props) {
  const go = (to: Route) => (e: MouseEvent) => {
    e.preventDefault();
    navigate(to);
  };
  const wispr = health?.mode === 'wispr-flow';

  return (
    <>
      <header className="header">
        <a href="/" className="brand" onClick={go('/')}>
          <img src="/icon.svg" alt="" />
          SaathiVoice
        </a>
        <span className={`pill ${wispr ? 'pill-success' : 'pill-brand'}`} title={health?.wispr.message}>
          <span className="dot" aria-hidden />
          {health ? (wispr ? 'Wispr Flow API' : 'Offline Deterministic') : 'Connecting…'}
        </span>
        <nav className="nav" aria-label="Views">
          {LINKS.map((l) => (
            <a key={l.to} href={l.to} onClick={go(l.to)} aria-current={route === l.to ? 'page' : undefined}>
              {l.label}
            </a>
          ))}
        </nav>
        <button className="btn btn-ghost" onClick={onToggleDrawer} aria-expanded={drawerOpen} aria-controls="a11y-drawer" aria-label="Accessibility settings">
          <span aria-hidden style={{ fontSize: '1.2rem' }}>Aa</span>
          <span className="small">Settings</span>
        </button>
      </header>
      {health && !wispr && <div className="offline-banner">WISPR_API_KEY not set. Running in Offline Deterministic + Browser Voice Mode. The full flow works without any key.</div>}
      {status !== 'open' && (
        <div className="conn-banner" role="status">
          {status === 'connecting' ? 'Connecting to SaathiVoice server…' : 'Connection lost. Reconnecting automatically…'}
        </div>
      )}
    </>
  );
}
