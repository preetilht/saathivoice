import { useCallback, useEffect, useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { AccessibilityBar } from './components/AccessibilityBar';
import { ElderConsole } from './components/ElderConsole';
import { CaregiverConsole } from './components/CaregiverConsole';
import { useSaathiSocket } from './hooks/useSaathiSocket';
import type { ClientRole } from './types';

export type Route = '/' | '/elder' | '/caregiver';
const ROUTES: Route[] = ['/', '/elder', '/caregiver'];
const ROLE: Record<Route, ClientRole> = { '/': 'judge', '/elder': 'elder', '/caregiver': 'caregiver' };

function currentRoute(): Route {
  const p = location.pathname.replace(/\/+$/, '') || '/';
  return (ROUTES as string[]).includes(p) ? (p as Route) : '/';
}

/** Small pushState router. Three routes do not justify a router dependency. */
function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const onPop = () => setRoute(currentRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigate = useCallback((r: Route) => {
    if (r !== location.pathname) history.pushState(null, '', r);
    setRoute(r);
  }, []);
  return [route, navigate];
}

export default function App() {
  const [route, navigate] = useRoute();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const socket = useSaathiSocket(ROLE[route]);

  useEffect(() => {
    document.title = route === '/elder' ? 'SaathiVoice · Bedside' : route === '/caregiver' ? 'SaathiVoice · Caregiver' : 'SaathiVoice · Judge View';
  }, [route]);

  return (
    <div className="app">
      <HeaderBar route={route} navigate={navigate} health={socket.health} status={socket.status} drawerOpen={drawerOpen} onToggleDrawer={() => setDrawerOpen((o) => !o)} />
      {drawerOpen && <AccessibilityBar />}
      <main className="main">
        {route === '/' && (
          <div className="split">
            <section aria-label="Elder bedside device">
              <p className="pane-label">Elder Bedside Mode</p>
              <ElderConsole socket={socket} />
            </section>
            <section aria-label="Caregiver console">
              <p className="pane-label">Caregiver Console</p>
              <CaregiverConsole socket={socket} />
            </section>
          </div>
        )}
        {route === '/elder' && <ElderConsole socket={socket} fullScreen />}
        {route === '/caregiver' && <CaregiverConsole socket={socket} />}
      </main>
    </div>
  );
}
