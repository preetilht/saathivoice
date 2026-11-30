// SaathiVoice server: Express REST + WebSocket push on 0.0.0.0:4000.
//
// Browser clients connect to /ws?role=elder|caregiver|judge and receive JSON
// state/speech/event pushes. The ESP32 bedside node connects to /ws?role=esp32,
// streams binary 16 kHz PCM frames, and sends {"type":"commit"} at end of speech.
// The server then transcribes the frames through Wispr Flow when a key is set.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { SaathiStore } from './stateStore.js';
import { WisprAdapter, WisprError, wisprLanguagesFor } from './wisprAdapter.js';
import { CHIMES, pcm16ToWav, SAMPLE_RATE } from './audio.js';
import type { ClientRole, ElderPhoneStatus, UiLang, HealthReport, Presence, ServerMessage, SttEngine } from './types.js';

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? '0.0.0.0';
const VERSION = '1.0.0';
const MAX_UTTERANCE = 300;
const MAX_ESP32_PCM_BYTES = SAMPLE_RATE * 2 * 30; // 30 s cap per utterance
const startedAt = Date.now();

const store = new SaathiStore();
const wispr = new WisprAdapter();

function health(): HealthReport {
  return {
    ok: true,
    service: 'saathivoice-server',
    version: VERSION,
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    mode: wispr.enabled ? 'wispr-flow' : 'offline-deterministic',
    wispr: wispr.status(),
    presence: store.snapshot().presence,
  };
}

// ---------------------------------------------------------------------------
// REST
// ---------------------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' }));
// Vite proxies /api in every normal setup, so CORS only matters for direct VITE_API_URL use.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return void res.sendStatus(204);
  next();
});

class BadRequest extends Error {}

function str(value: unknown, field: string, max = MAX_UTTERANCE): string {
  if (typeof value !== 'string' || !value.trim()) throw new BadRequest(`"${field}" must be a non-empty string`);
  if (value.length > max) throw new BadRequest(`"${field}" exceeds ${max} characters`);
  return value.trim();
}

function strList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) throw new BadRequest(`"${field}" must be a string array`);
  return (value as string[]).map((v) => v.trim()).filter(Boolean).slice(0, 40);
}

const route =
  (fn: (req: Request, res: Response) => unknown | Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);

const STT_ENGINES: SttEngine[] = ['browser-web-speech', 'tap-simulated', 'wispr-flow', 'esp32'];

// The app lives on the client port. Anyone who opens the API port directly
// (e.g. http://localhost:4000) is sent to the app instead of a bare "Cannot GET /".
// Single-container mode (live deploys such as Render): STATIC_DIR points at the built client,
// so one HTTPS origin serves the app, /api and /ws. In docker compose it is unset and the
// separate client container serves the app, so "/" here just redirects there.
const STATIC_DIR = process.env.STATIC_DIR;
const SERVE_APP = !!STATIC_DIR && fs.existsSync(path.join(STATIC_DIR, 'index.html'));
const CLIENT_PORT = Number(process.env.CLIENT_PORT ?? 5173);
if (!SERVE_APP) app.get('/', (req, res) => res.redirect(302, `${req.protocol}://${req.hostname}:${CLIENT_PORT}/`));

app.get('/api/health', (_req, res) => res.json(health()));
app.get('/api/state', (_req, res) => res.json(store.snapshot()));

app.post(
  '/api/utterance',
  route((req, res) => {
    const text = str(req.body?.text, 'text');
    const engine = STT_ENGINES.includes(req.body?.source) ? (req.body.source as SttEngine) : 'tap-simulated';
    const trace = store.handleUtterance(text, engine);
    res.json({ trace, phase: store.snapshot().phase });
  }),
);

/** Wispr Flow path: browser push-to-talk sends 16 kHz WAV (base64), the server transcribes it, then runs it through the NLU. */
app.post(
  '/api/transcribe',
  route(async (req, res) => {
    const audio = str(req.body?.audio, 'audio', 34_000_000);
    const stt = await wispr.transcribe(audio, { languages: wisprLanguagesFor(req.body?.lang), dictionary: store.vocabulary() });
    if (!stt.text) return void res.json({ stt, trace: null });
    const trace = store.handleUtterance(stt.text, 'wispr-flow', stt.latencyMs);
    res.json({ stt, trace });
  }),
);

app.post('/api/tts-end', (req, res) => {
  if (typeof req.body?.speechId === 'string') store.ttsEnded(req.body.speechId);
  res.json({ ok: true });
});

app.post('/api/call/cancel', (_req, res) => {
  store.cancelCall('tap');
  res.json({ phase: store.snapshot().phase });
});

app.post('/api/call/hangup', (_req, res) => {
  store.hangUp('tap');
  res.json({ phase: store.snapshot().phase });
});

app.post(
  '/api/sos',
  route((req, res) => {
    store.triggerSos(typeof req.body?.reason === 'string' ? req.body.reason.slice(0, MAX_UTTERANCE) : 'SOS button pressed');
    res.json({ phase: store.snapshot().phase });
  }),
);

app.post('/api/sos/ack', (req, res) => {
  const role = req.body?.role === 'caretaker' ? 'caretaker' : 'caregiver';
  const by = typeof req.body?.by === 'string' ? req.body.by.slice(0, 60) : undefined;
  store.acknowledgeSos(role, by);
  res.json({ phase: store.snapshot().phase });
});

app.post('/api/tasks/:id/toggle', (req, res) => {
  const by = typeof req.body?.by === 'string' && req.body.by.trim() ? req.body.by.trim().slice(0, 60) : store.snapshot().caretakerName;
  const task = store.toggleTask(req.params.id, by);
  if (!task) return void res.status(404).json({ error: 'Task not found' });
  res.json(task);
});

app.post(
  '/api/settings',
  route((req, res) => {
    const opt = (v: unknown, f: string) => (v === undefined ? undefined : str(v, f, 40));
    const elderLang = ['hi', 'mr', 'kn', 'en'].includes(req.body?.elderLang) ? (req.body.elderLang as UiLang) : undefined;
    store.setNames({ elderName: opt(req.body?.elderName, 'elderName'), caretakerName: opt(req.body?.caretakerName, 'caretakerName'), elderLang });
    const { elderName, caretakerName } = store.snapshot();
    res.json({ elderName, caretakerName, elderLang: store.snapshot().elderLang });
  }),
);

app.post(
  '/api/pages',
  route((req, res) => {
    const page = store.queuePage(str(req.body?.text, 'text', 240), typeof req.body?.from === 'string' ? req.body.from.slice(0, 60) : 'Family');
    res.status(201).json(page);
  }),
);

app.post('/api/pages/:id/ack', (req, res) => {
  store.acknowledgePage(req.params.id, 'Tapped "Thik hai"');
  res.json({ ok: true });
});

app.post(
  '/api/contacts',
  route((req, res) => {
    const contact = store.upsertContact({
      name: str(req.body?.name, 'name', 60),
      relation: str(req.body?.relation ?? 'Family', 'relation', 40),
      phone: str(req.body?.phone ?? '—', 'phone', 30),
      aliases: strList(req.body?.aliases ?? [], 'aliases'),
      spoken: typeof req.body?.spoken === 'string' && req.body.spoken.trim() ? str(req.body.spoken, 'spoken', 60) : undefined,
    });
    res.status(201).json(contact);
  }),
);

app.patch(
  '/api/contacts/:id',
  route((req, res) => {
    const existing = store.contact(req.params.id);
    if (!existing) return void res.status(404).json({ error: 'Contact not found' });
    const contact = store.upsertContact({
      id: existing.id,
      name: req.body?.name !== undefined ? str(req.body.name, 'name', 60) : existing.name,
      relation: req.body?.relation !== undefined ? str(req.body.relation, 'relation', 40) : existing.relation,
      phone: req.body?.phone !== undefined ? str(req.body.phone, 'phone', 30) : existing.phone,
      aliases: req.body?.aliases !== undefined ? strList(req.body.aliases, 'aliases') : existing.aliases,
      spoken: typeof req.body?.spoken === 'string' ? req.body.spoken.trim().slice(0, 60) || undefined : existing.spoken,
    });
    res.json(contact);
  }),
);

app.delete('/api/contacts/:id', (req, res) => {
  res.status(store.removeContact(req.params.id) ? 204 : 404).end();
});

app.post(
  '/api/elder-phone',
  route((req, res) => {
    const status = req.body?.status as ElderPhoneStatus;
    if (!['SILENT', 'NORMAL', 'UNREACHABLE'].includes(status)) throw new BadRequest('status must be SILENT | NORMAL | UNREACHABLE');
    store.setElderPhone(status);
    res.json({ elderPhone: status });
  }),
);

app.post('/api/simulate/evening-checkin', (_req, res) => res.status(201).json(store.simulateEveningCheckIn()));

app.post('/api/reset', (_req, res) => {
  store.reset();
  res.json(store.snapshot());
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

if (SERVE_APP) {
  const root = path.resolve(STATIC_DIR!);
  app.use(
    express.static(root, {
      // Hashed bundles can be cached; the HTML shell and service worker must always revalidate.
      setHeaders: (res, file) => {
        if (/\/assets\//.test(file)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  // SPA routes (/elder, /caretaker, /caregiver) fall back to the app shell.
  app.get(/^\/(?!api\/|ws).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(root, 'index.html'));
  });
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof BadRequest) return void res.status(400).json({ error: err.message });
  if (err instanceof WisprError) return void res.status(err.status ?? 502).json({ error: err.message, fallback: 'browser-web-speech' });
  if ((err as { type?: string }).type === 'entity.too.large') return void res.status(413).json({ error: 'Payload too large' });
  console.error('[saathivoice] unhandled error', err);
  res.status(500).json({ error: 'Internal error' });
});

// ---------------------------------------------------------------------------
// WebSocket
// ---------------------------------------------------------------------------

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 * 1024 });

interface Peer {
  role: ClientRole;
  alive: boolean;
  pcm: Buffer[];
  pcmBytes: number;
}
const peers = new Map<WebSocket, Peer>();
const ROLES: ClientRole[] = ['elder', 'caretaker', 'caregiver', 'judge', 'esp32'];

function presence(): Presence {
  const p: Presence = { elder: 0, caretaker: 0, caregiver: 0, judge: 0, esp32: 0 };
  for (const peer of peers.values()) p[peer.role]++;
  return p;
}

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(msg: ServerMessage) {
  const data = JSON.stringify(msg);
  for (const [ws, peer] of peers) if (peer.role !== 'esp32' && ws.readyState === WebSocket.OPEN) ws.send(data);
}

/** The ESP32 has no screen and no TTS. It gets the text for its serial log and a PCM chime it can play right away. */
function toEsp32(json: object, pcm?: Buffer) {
  for (const [ws, peer] of peers) {
    if (peer.role !== 'esp32' || ws.readyState !== WebSocket.OPEN) continue;
    ws.send(JSON.stringify(json));
    if (pcm) ws.send(pcm, { binary: true });
  }
}

store.on('state', (state) => broadcast({ type: 'STATE', state }));
store.on('event', (event) => broadcast({ type: 'EVENT', event }));
store.on('sos', (sos) => broadcast({ type: 'SOS_ALERT', sos }));
store.on('speak', (speech) => {
  broadcast({ type: 'SPEAK', speech });
  const chime = speech.kind === 'sos' ? CHIMES.sos() : speech.kind === 'page' ? CHIMES.page() : speech.kind === 'confirm' ? CHIMES.confirm() : undefined;
  toEsp32({ type: 'say', id: speech.id, kind: speech.kind, text: speech.text }, chime);
});

async function handleEsp32Commit(ws: WebSocket, peer: Peer) {
  const pcm = Buffer.concat(peer.pcm);
  peer.pcm = [];
  peer.pcmBytes = 0;
  const seconds = (pcm.length / 2 / SAMPLE_RATE).toFixed(1);
  if (pcm.length < SAMPLE_RATE * 2 * 0.3) return; // under 300 ms: a button bounce, not speech
  if (!wispr.enabled) {
    ws.send(JSON.stringify({ type: 'info', message: `Received ${seconds}s audio. Set WISPR_API_KEY to transcribe bedside audio.` }));
    console.log(`[esp32] ${seconds}s PCM received (offline mode, not transcribed)`);
    return;
  }
  try {
    const stt = await wispr.transcribe(pcm16ToWav(pcm).toString('base64'), { languages: wisprLanguagesFor('hi-IN'), dictionary: store.vocabulary() });
    if (stt.text) store.handleUtterance(stt.text, 'esp32', stt.latencyMs);
  } catch (err) {
    console.error('[esp32] transcription failed:', (err as Error).message);
  }
}

function handleMessage(ws: WebSocket, peer: Peer, data: RawData, isBinary: boolean) {
  if (isBinary) {
    if (peer.role !== 'esp32') return;
    const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    if (peer.pcmBytes + chunk.length > MAX_ESP32_PCM_BYTES) return;
    peer.pcm.push(chunk);
    peer.pcmBytes += chunk.length;
    return;
  }
  let msg: { type?: string; text?: string; speechId?: string };
  try {
    msg = JSON.parse(data.toString());
  } catch {
    return;
  }
  switch (msg.type) {
    case 'commit':
      if (peer.role === 'esp32') void handleEsp32Commit(ws, peer);
      break;
    case 'sos': // physical SOS button on the bedside node
      store.triggerSos(peer.role === 'esp32' ? 'Bedside SOS button' : 'SOS');
      break;
    case 'utterance':
      if (typeof msg.text === 'string' && msg.text.trim()) store.handleUtterance(msg.text.slice(0, MAX_UTTERANCE), peer.role === 'esp32' ? 'esp32' : 'browser-web-speech');
      break;
    case 'tts_end':
      if (typeof msg.speechId === 'string') store.ttsEnded(msg.speechId);
      break;
  }
}

wss.on('connection', (ws, req) => {
  const role = new URL(req.url ?? '/ws', 'http://localhost').searchParams.get('role') as ClientRole;
  const peer: Peer = { role: ROLES.includes(role) ? role : 'judge', alive: true, pcm: [], pcmBytes: 0 };
  peers.set(ws, peer);
  store.setPresence(presence());
  console.log(`[ws] ${peer.role} connected (${peers.size} total)`);

  if (peer.role === 'esp32') ws.send(JSON.stringify({ type: 'hello', sampleRate: SAMPLE_RATE, wispr: wispr.enabled }));
  else send(ws, { type: 'HELLO', state: store.snapshot(), health: health() });

  ws.on('pong', () => (peer.alive = true));
  ws.on('message', (data, isBinary) => handleMessage(ws, peer, data, isBinary));
  ws.on('close', () => {
    peers.delete(ws);
    store.setPresence(presence());
    console.log(`[ws] ${peer.role} disconnected (${peers.size} total)`);
  });
  ws.on('error', (err) => console.warn(`[ws] ${peer.role} error:`, err.message));
});

// Drop sockets that stop answering pings, e.g. after a phone sleeps or Wi-Fi drops.
const heartbeat = setInterval(() => {
  for (const [ws, peer] of peers) {
    if (!peer.alive) {
      ws.terminate();
      continue;
    }
    peer.alive = false;
    ws.ping();
  }
}, 30_000);

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[saathivoice] Port ${PORT} is already in use. Stop the other process or run with PORT=<free port>.`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const h = health();
  console.log(`[saathivoice] listening on http://${HOST}:${PORT}  (ws path /ws)`);
  console.log(`[saathivoice] ${h.wispr.message}`);
  if (SERVE_APP) console.log(`[saathivoice] serving the web app from ${STATIC_DIR} (single-container mode)`);
});

// Docker sends SIGTERM. Exit fast and cleanly so `docker compose down` does not wait 10 s.
function shutdown(signal: string) {
  console.log(`[saathivoice] ${signal} received, shutting down`);
  clearInterval(heartbeat);
  store.shutdown();
  for (const ws of peers.keys()) ws.close(1001, 'server shutting down');
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
