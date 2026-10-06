import type { AICredentials } from './credentials';
import { CleaningError } from './errors';

export type CompletionInput = { system: string; user: string; signal: AbortSignal };
export interface CleaningProvider {
  readonly name: string;
  readonly model: string;
  complete(input: CompletionInput): Promise<string>;
}

const TRUNCATED = 'AIの出力が途中で途切れました。結果は反映していません。文章を短く分けて、もう一度お試しください。';
const INVALID_RESULT = 'AIから有効な文章を受け取れませんでした。入力やモデルを確認して、もう一度お試しください。';

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function requireText(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 40_000) throw new CleaningError(INVALID_RESULT, 502);
  return value.trim();
}

export function parseOpenAIResult(value: unknown): string {
  const body = object(value);
  const choice = object(Array.isArray(body.choices) ? body.choices[0] : undefined);
  if (choice.finish_reason === 'length') throw new CleaningError(TRUNCATED, 502);
  const message = object(choice.message);
  if (choice.finish_reason !== 'stop' || message.refusal) throw new CleaningError(INVALID_RESULT, 502);
  return requireText(message.content);
}

export function parseAnthropicResult(value: unknown): string {
  const body = object(value);
  if (body.stop_reason === 'max_tokens' || body.stop_reason === 'model_context_window_exceeded') throw new CleaningError(TRUNCATED, 502);
  if (body.stop_reason !== 'end_turn' || !Array.isArray(body.content)) throw new CleaningError(INVALID_RESULT, 502);
  const blocks = body.content.map(object).filter((block) => block.type === 'text');
  if (blocks.some((block) => typeof block.text !== 'string')) throw new CleaningError(INVALID_RESULT, 502);
  return requireText(blocks.map((block) => block.text).join(''));
}

export function parseGeminiResult(value: unknown): string {
  const body = object(value);
  const candidate = object(Array.isArray(body.candidates) ? body.candidates[0] : undefined);
  if (candidate.finishReason === 'MAX_TOKENS') throw new CleaningError(TRUNCATED, 502);
  const content = object(candidate.content);
  if (candidate.finishReason !== 'STOP' || !Array.isArray(content.parts)) throw new CleaningError(INVALID_RESULT, 502);
  return requireText(content.parts.map(object).filter((part) => part.thought !== true && typeof part.text === 'string').map((part) => part.text).join(''));
}

async function requestCompletion(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal): Promise<unknown> {
  const timeoutSignal = AbortSignal.timeout(90_000);
  const combined = AbortSignal.any([signal, timeoutSignal]);
  try {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body), signal: combined, cache: 'no-store', redirect: 'error',
    });
    if (!response.ok) {
      // Never expose upstream response bodies: they may repeat submitted text or credentials.
      void response.body?.cancel().catch(() => undefined);
      if (response.status === 401 || response.status === 403) throw new CleaningError('APIキーが認証されませんでした。設定でキーと利用権限を確認してください。', 401);
      if (response.status === 429) throw new CleaningError('AIサービスの利用上限に達しました。利用枠を確認するか、少し待ってお試しください。', 429);
      if (response.status === 400 || response.status === 404) throw new CleaningError('AIサービスがリクエストを受け付けませんでした。モデル名と利用権限を確認してください。', 502);
      throw new CleaningError('AIサービスに接続できませんでした。少し待って、もう一度お試しください。', 502);
    }
    const result: unknown = await response.json();
    combined.throwIfAborted();
    return result;
  } catch (error) {
    if (combined.aborted) throw combined.reason;
    if (error instanceof CleaningError) throw error;
    throw new CleaningError('AIサービスとの通信に失敗しました。接続を確認して、もう一度お試しください。', 502);
  }
}

/** Credentials are used only for this request; providers never persist them or expose them in output. */
export function createProvider(credentials: AICredentials): CleaningProvider {
  const { provider, apiKey, model } = credentials;
  return {
    name: provider, model,
    async complete({ system, user, signal }) {
      if (provider === 'openai') {
        const value = await requestCompletion('https://api.openai.com/v1/chat/completions', {
          Authorization: `Bearer ${apiKey}`,
        }, {
          model, store: false, max_completion_tokens: 12_000,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }, signal);
        return parseOpenAIResult(value);
      }
      if (provider === 'anthropic') {
        const value = await requestCompletion('https://api.anthropic.com/v1/messages', {
          'x-api-key': apiKey, 'anthropic-version': '2023-06-01',
        }, { model, max_tokens: 12_000, system, messages: [{ role: 'user', content: user }] }, signal);
        return parseAnthropicResult(value);
      }
      const value = await requestCompletion(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        'x-goog-api-key': apiKey,
      }, {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: 16_000 },
      }, signal);
      return parseGeminiResult(value);
    },
  };
}
