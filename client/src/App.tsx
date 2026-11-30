import { useCallback, useEffect, useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { AccessibilityBar } from './components/AccessibilityBar';
import { ElderConsole } from './components/ElderConsole';
import { CaregiverConsole } from './components/CaregiverConsole';
import { CaretakerConsole } from './components/CaretakerConsole';
import { useSaathiSocket } from './hooks/useSaathiSocket';
import { Icon } from './components/ui/Icon';
import type { ClientRole } from './types';

export type Route = '/' | '/elder' | '/caretaker' | '/caregiver';
const ROUTES: Route[] = ['/', '/elder', '/caretaker', '/caregiver'];
const ROLE: Record<Route, ClientRole> = { '/': 'judge', '/elder': 'elder', '/caretaker': 'caretaker', '/caregiver': 'caregiver' };
const TITLES: Record<Route, string> = {
  '/': 'SaathiVoice · Demo',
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
      <main className={`main ${route === '/caretaker' || route === '/caregiver' ? 'main-mid' : ''}`}>
        {route === '/' && (
          <>
          <p className="demo-note" role="note">
            <Icon name="flask" />
            <span>
              <b>Demo view.</b> In real life each person uses their own device: the elder's bedside phone, the caretaker's phone and the family's
              phone. They're shown side by side here so you can test the whole loop in one tab.
            </span>
          </p>
          <div className="judge">
            <section aria-labelledby="dev-elder">
              <h2 className="device-label" id="dev-elder">
                <Icon name="bed" /> Elder · bedside device
              </h2>
              <ElderConsole socket={socket} />
            </section>
            <section aria-labelledby="dev-caretaker">
              <h2 className="device-label" id="dev-caretaker">
                <Icon name="home" /> Caretaker · at home
              </h2>
              <CaretakerConsole socket={socket} />
            </section>
            <section aria-labelledby="dev-family">
              <h2 className="device-label" id="dev-family">
                <Icon name="users" /> Family · away from home
              </h2>
              <CaregiverConsole socket={socket} />
            </section>
          </div>
          </>
        )}
        {route === '/elder' && <ElderConsole socket={socket} fullScreen />}
        {route === '/caretaker' && <CaretakerConsole socket={socket} />}
        {route === '/caregiver' && <CaregiverConsole socket={socket} />}
      </main>
    </div>
  );
}
