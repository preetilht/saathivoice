import { useEffect, useState } from 'react';

// One alarm for the whole page. In the judge view both the Caretaker and Caregiver
// consoles are mounted, so this uses a shared, reference-counted ring loop rather than
// two overlapping chimes.

let ctx: AudioContext | null = null;
let activeCount = 0;
let ringTimer: number | undefined;
const gestureListeners = new Set<(needs: boolean) => void>();

const audio = () => (ctx ??= new AudioContext());
const notify = () => gestureListeners.forEach((fn) => fn(audio().state !== 'running'));

function ring() {
  const c = audio();
  if (c.state !== 'running') return notify();
  const t = c.currentTime;
  [880, 660, 880, 660].forEach((f, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0, t + i * 0.28);
    gain.gain.linearRampToValueAtTime(0.35, t + i * 0.28 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.28 + 0.26);
    osc.connect(gain).connect(c.destination);
    osc.start(t + i * 0.28);
    osc.stop(t + i * 0.28 + 0.27);
  });
  // Chrome blocks (and logs an error for) vibrate before the first user tap.
  const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
  if (activated) navigator.vibrate?.([200, 100, 200]);
}

function start() {
  if (activeCount++ > 0) return;
  void audio().resume().catch(() => undefined).finally(notify);
  ring();
  ringTimer = window.setInterval(ring, 2400);
}

function stop() {
  if (--activeCount > 0) return;
  activeCount = 0;
  window.clearInterval(ringTimer);
}

// Browsers keep audio locked until a user gesture, so unlock on the first tap anywhere.
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => void audio().resume().then(notify));
}

/** Rings while `active`. Returns true when the browser still needs a tap before sound can play. */
export function useAlarm(active: boolean): boolean {
  const [needsGesture, setNeedsGesture] = useState(false);
  useEffect(() => {
    gestureListeners.add(setNeedsGesture);
    return () => void gestureListeners.delete(setNeedsGesture);
  }, []);
  useEffect(() => {
    if (!active) return;
    start();
    return stop;
  }, [active]);
  return active && needsGesture;
}
