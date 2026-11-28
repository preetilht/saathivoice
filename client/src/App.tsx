import { useCallback, useEffect, useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { AccessibilityBar } from './components/AccessibilityBar';
import { ElderConsole } from './components/ElderConsole';
import { CaregiverConsole } from './components/CaregiverConsole';
import { CaretakerConsole } from './components/CaretakerConsole';
import { useSaathiSocket } from './hooks/useSaathiSocket';
import type { ClientRole } from './types';

export type Route = '/' | '/elder' | '/caretaker' | '/caregiver';
const ROUTES: Route[] = ['/', '/elder', '/caretaker', '/caregiver'];
const ROLE: Record<Route, ClientRole> = { '/': 'judge', '/elder': 'elder', '/caretaker': 'caretaker', '/caregiver': 'caregiver' };
const TITLES: Record<Route, string> = {
  '/': 'SaathiVoice · Judge View',
  '/elder': 'SaathiVoice · Bedside',
  '/caretaker': 'SaathiVoice · Caretaker',
  '/caregiver': 'SaathiVoice · Family Caregiver',
};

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
    document.title = TITLES[route];
  }, [route]);

  return (
    <div className="app">
      <HeaderBar route={route} navigate={navigate} health={socket.health} status={socket.status} drawerOpen={drawerOpen} onToggleDrawer={() => setDrawerOpen((o) => !o)} />
      {drawerOpen && <AccessibilityBar />}
      <main className="main">
        {route === '/' && (
          <div className="split split-3">
            <section aria-label="Elder bedside device">
              <p className="pane-label">① Elder · bedside device</p>
              <ElderConsole socket={socket} />
            </section>
            <section aria-label="Caretaker console">
              <p className="pane-label">② Caretaker · at home</p>
              <CaretakerConsole socket={socket} />
            </section>
            <section aria-label="Family caregiver console">
              <p className="pane-label">③ Family caregiver · away</p>
              <CaregiverConsole socket={socket} />
            </section>
          </div>
        )}
        {route === '/elder' && <ElderConsole socket={socket} fullScreen />}
        {route === '/caretaker' && <CaretakerConsole socket={socket} />}
        {route === '/caregiver' && <CaregiverConsole socket={socket} />}
      </main>
    </div>
  );
}
