// Pluggable speech-to-text adapter for the Wispr Flow Voice API.
//
// Shape follows https://api-docs.wisprflow.ai (REST transcribe):
//   POST https://platform-api.wisprflow.ai/api/v1/dash/api
//   Authorization: Bearer <WISPR_API_KEY>
//   { audio: <base64 16kHz WAV>, language: ["hi", ...], context: { app, dictionary_context, ... } }
//   → { id, text, detected_language, total_time, generated_tokens }
//
// Wispr returns a transcript and no intent. SaathiVoice always runs intent and contact
// resolution in its own deterministic engine, so the voice flow works the same with or
// without a key. Wispr only improves recognition, and the family's contact aliases go
// in as dictionary_context to bias it toward the names that matter.

export const DEFAULT_WISPR_URL = 'https://platform-api.wisprflow.ai/api/v1/dash/api';
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

export interface WisprContext {
  app: { name: string; type: 'email' | 'ai' | 'other' };
  dictionary_context: string[];
  user_first_name?: string;
}

export interface WisprTranscribeRequest {
  audio: string;
  language?: string[];
  context?: WisprContext;
}

export interface WisprTranscribeResponse {
  id: string;
  text: string;
  detected_language?: string;
  total_time?: number;
  generated_tokens?: number;
}

export interface SttResult {
  text: string;
  detectedLanguage?: string;
  /** Wall-clock round trip, measured here. */
  latencyMs: number;
  /** Wispr's own server-side processing time. */
  providerMs?: number;
  requestId?: string;
}

export interface TranscribeOptions {
  /** ISO 639-1 codes. More than one entry acts as a hint, not a forced language. */
  languages: string[];
  dictionary: string[];
}

export class WisprError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'WisprError';
  }
}

export class WisprAdapter {
  private readonly apiKey: string | undefined;
  readonly endpoint: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const key = env.WISPR_API_KEY?.trim();
    this.apiKey = key ? key : undefined;
    this.endpoint = env.WISPR_API_URL?.trim() || DEFAULT_WISPR_URL;
  }

  get enabled(): boolean {
    return !!this.apiKey;
  }

  status() {
    return {
      enabled: this.enabled,
      endpoint: this.endpoint,
      message: this.enabled
        ? 'Wispr Flow Voice API connected. Transcripts go through the offline deterministic NLU.'
        : 'WISPR_API_KEY not set. Running in Offline Deterministic + Browser Voice Mode.',
    };
  }

  /** Builds the exact request body sent to Wispr. Exposed for tests and the engine panel. */
  buildRequest(wavBase64: string, opts: TranscribeOptions): WisprTranscribeRequest {
    return {
      audio: wavBase64,
      language: opts.languages,
      context: {
        app: { name: 'SaathiVoice', type: 'other' },
        // Family names and nicknames are the words most likely to be misheard.
        dictionary_context: [...new Set(opts.dictionary)].slice(0, 200),
      },
    };
  }

  async transcribe(wavBase64: string, opts: TranscribeOptions): Promise<SttResult> {
    if (!this.apiKey) throw new WisprError('Wispr Flow is not configured (WISPR_API_KEY missing)', 503);
    if (Buffer.byteLength(wavBase64, 'base64') > MAX_AUDIO_BYTES) throw new WisprError('Audio exceeds 25MB Wispr limit', 413);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const started = Date.now();
    try {
      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify(this.buildRequest(wavBase64, opts)),
        signal: controller.signal,
      });
      if (!res.ok) {
        let detail = res.statusText;
        try {
          const body = (await res.json()) as { detail?: string };
          if (body.detail) detail = body.detail;
        } catch {
          /* non-JSON error body */
        }
        throw new WisprError(`Wispr Flow ${res.status}: ${detail}`, res.status);
      }
      const body = (await res.json()) as WisprTranscribeResponse;
      return {
        text: (body.text ?? '').trim(),
        detectedLanguage: body.detected_language,
        latencyMs: Date.now() - started,
        providerMs: body.total_time,
        requestId: body.id,
      };
    } catch (err) {
      if (err instanceof WisprError) throw err;
      if ((err as Error).name === 'AbortError') throw new WisprError(`Wispr Flow timed out after ${TIMEOUT_MS}ms`, 504);
      throw new WisprError(`Wispr Flow request failed: ${(err as Error).message}`, 502);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Maps a BCP-47 UI language ("mr-IN") to the Wispr language hint list. Hinglish is common, so English always rides along. */
export function wisprLanguagesFor(uiLang: string | undefined): string[] {
  const primary = (uiLang ?? 'hi-IN').split('-')[0].toLowerCase();
  return [...new Set([['hi', 'mr', 'kn'].includes(primary) ? primary : 'hi', 'en'])];
}
