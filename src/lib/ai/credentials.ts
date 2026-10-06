import { CleaningError } from './errors';

export type AIProviderName = 'openai' | 'anthropic' | 'gemini';
export type AICredentials = { provider: AIProviderName; apiKey: string; model: string };
export const DEFAULT_MODELS: Record<AIProviderName, string> = {
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-haiku-4-5',
  gemini: 'gemini-3.8-flash',
};

export function validateCredentials(value: unknown): AICredentials {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CleaningError('AIを使うには、設定からご自身のAPIキーを入力してください。', 400);
  }
  const input = value as Record<string, unknown>;
  if (typeof input.provider !== 'string' || !Object.hasOwn(DEFAULT_MODELS, input.provider)) {
    throw new CleaningError('対応するAIサービスを選んでください。', 400);
  }
  if (typeof input.apiKey !== 'string' || !/^[!-~]{16,512}$/.test(input.apiKey)) {
    throw new CleaningError('APIキーの形式を確認してください。空白や改行は含められません。', 400);
  }
  if (input.model !== undefined && (typeof input.model !== 'string' || (input.model !== '' && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(input.model)))) {
    throw new CleaningError('モデル名の形式を確認してください。', 400);
  }
  const provider = input.provider as AIProviderName;
  return { provider, apiKey: input.apiKey, model: (input.model as string | undefined) || DEFAULT_MODELS[provider] };
}
