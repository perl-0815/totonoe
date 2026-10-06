import type { CleanRequest, CleaningMode, CleaningOptions } from '../types';
import { CleaningError } from './errors';
import { validateCredentials, type AICredentials } from './credentials';

export const MAX_INPUT_CHARACTERS = 100_000;
export const MAX_REQUEST_BYTES = 640_000;
const MODES = new Set<CleaningMode>(['clean', 'readable', 'interview', 'feedback', 'meeting']);
const OPTION_KEYS: (keyof CleaningOptions)[] = [
  'removeFillers', 'removeRestarts', 'removeRepetitions', 'fixPunctuation',
  'splitParagraphs', 'formatSpeakers', 'writtenStyle', 'preserveOriginal',
];

export function validateCleanRequest(value: unknown): CleanRequest & { credentials: AICredentials } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CleaningError('入力の形式を確認してください。', 400);
  }
  const body = value as Record<string, unknown>;
  if (typeof body.text !== 'string' || !body.text.trim()) {
    throw new CleaningError('整える文章を入力してください。', 400);
  }
  if (body.text.length > MAX_INPUT_CHARACTERS) {
    throw new CleaningError('一度に整えられる文章は100,000文字までです。分けて入力してください。', 413);
  }
  if (!MODES.has(body.mode as CleaningMode)) throw new CleaningError('整形モードを選び直してください。', 400);
  if (!body.options || typeof body.options !== 'object' || Array.isArray(body.options)) {
    throw new CleaningError('整形の詳細設定を確認してください。', 400);
  }
  const options = body.options as Record<string, unknown>;
  if (OPTION_KEYS.some((key) => typeof options[key] !== 'boolean') || Object.keys(options).some((key) => !OPTION_KEYS.includes(key as keyof CleaningOptions))) {
    throw new CleaningError('整形の詳細設定を確認してください。', 400);
  }
  return { text: body.text, mode: body.mode as CleaningMode, options: options as CleaningOptions, credentials: validateCredentials(body.credentials) };
}

export async function readRequestJson(request: Request, signal: AbortSignal): Promise<unknown> {
  const declaredLength = Number(request.headers.get('content-length'));
  if (declaredLength > MAX_REQUEST_BYTES) throw new CleaningError('入力データが大きすぎます。文章を分けてお試しください。', 413);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new CleaningError('JSON形式で文章を送信してください。', 415);
  }
  if (!request.body) throw new CleaningError('整える文章を入力してください。', 400);
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new CleaningError('入力データが大きすぎます。文章を分けてお試しください。', 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (error instanceof CleaningError || signal.aborted) throw error;
    throw new CleaningError('入力データを読み取れませんでした。もう一度お試しください。', 400);
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
