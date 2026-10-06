import { CleaningError } from './errors';

type ProcessLimits = { active: number; starts: number[] };
const globalState = globalThis as typeof globalThis & { __totonoeAILimits?: ProcessLimits };

/** In-process guard for a local/single-instance app; not a distributed deployment quota. */
export function acquireRequest(): () => void {
  const state = globalState.__totonoeAILimits ??= { active: 0, starts: [] };
  const now = Date.now();
  state.starts = state.starts.filter((start) => now - start < 60_000);
  if (state.active >= 2) throw new CleaningError('ほかの文章を処理中です。処理が終わってから、もう一度お試しください。', 429);
  if (state.starts.length >= 12) throw new CleaningError('短時間に多くの処理が実行されました。1分ほど待ってお試しください。', 429);
  state.active += 1;
  state.starts.push(now);
  let released = false;
  return () => {
    if (!released) { state.active -= 1; released = true; }
  };
}

export function checkOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  const allowedOrigin = new URL(request.url).origin;
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin !== null && origin !== allowedOrigin)) {
    throw new CleaningError('このページからのリクエストは受け付けられません。アプリを開き直してください。', 403);
  }
}
