import type { MouseEvent } from 'react';
import type { Route } from '../App';
import type { SocketStatus } from '../hooks/useSaathiSocket';
import type { HealthReport } from '../types';
import { Icon, type IconName } from './ui/Icon';
import { Badge } from './ui/primitives';

interface Props {
  route: Route;
  navigate: (r: Route) => void;
  health: HealthReport | null;
  status: SocketStatus;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
}

// The three real people. "Demo" is a reviewer tool, so it sits apart from them.
const LINKS: Array<{ to: Route; label: string; icon: IconName }> = [
  { to: '/elder', label: 'Elder', icon: 'bed' },
  { to: '/caretaker', label: 'Caretaker', icon: 'home' },
  { to: '/caregiver', label: 'Family', icon: 'users' },
];

export function HeaderBar({ route, navigate, health, status, drawerOpen, onToggleDrawer }: Props) {
  const go = (to: Route) => (e: MouseEvent) => {
    e.preventDefault();
    navigate(to);
  };
  const wispr = health?.mode === 'wispr-flow';

  return (
    <>
      <header className="topbar">
        <a href="/" className="brand" onClick={go('/')} aria-label="SaathiVoice home">
          <span className="brand-mark">
            <Icon name="mic" />
          </span>
          <span className="brand-text">SaathiVoice</span>
        </a>
        <nav className="roles" aria-label="Screens">
          <a href="/" onClick={go('/')} aria-current={route === '/' ? 'page' : undefined} aria-label="Demo: all three screens together" className="demo-link">
            <Icon name="flask" />
            <span>Demo</span>
          </a>
          <span className="roles-divider" aria-hidden />
          {LINKS.map((l) => (
            <a key={l.to} href={l.to} onClick={go(l.to)} aria-current={route === l.to ? 'page' : undefined} aria-label={l.label}>
              <Icon name={l.icon} />
              <span>{l.label}</span>
            </a>
          ))}
        </nav>
        <div className="topbar-end">
          {health && (
            // Offline is the normal, fully working mode, so it is a quiet chip, not a warning banner.
            <span className="mode-chip" title={health.wispr.message}>
              <Badge tone={wispr ? 'success' : 'brand'} dot>
                <span className="mode-text">{wispr ? 'Wispr Flow connected' : 'Offline mode · no keys needed'}</span>
              </Badge>
            </span>
          )}
          <button className="btn btn-quiet btn-icon" onClick={onToggleDrawer} aria-expanded={drawerOpen} aria-controls="settings-drawer" aria-label="Display and voice settings">
            <Icon name="settings" />
          </button>
        </div>
      </header>
      {status !== 'open' && (
        <div className="conn-strip" role="status">
          <Icon name="wifiOff" />
          {status === 'connecting' ? 'Connecting to SaathiVoice…' : 'Connection lost. Reconnecting automatically…'}
        </div>
      )}
    </>
  );
}
