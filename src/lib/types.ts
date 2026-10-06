export type CleaningMode = 'clean' | 'readable' | 'interview' | 'feedback' | 'meeting';
export type CleaningOptions = {
  removeFillers: boolean;
  removeRestarts: boolean;
  removeRepetitions: boolean;
  fixPunctuation: boolean;
  splitParagraphs: boolean;
  formatSpeakers: boolean;
  writtenStyle: boolean;
  preserveOriginal: boolean;
};
export type AICredentials = { apiKey: string; provider: 'openai' | 'anthropic' | 'gemini'; model?: string };
export type CleanRequest = { text: string; mode: CleaningMode; options: CleaningOptions; credentials?: AICredentials };
export type CleanEvent =
  | { type: 'progress'; completed: number; total: number }
  | { type: 'complete'; text: string; chunks: number; provider: string }
  | { type: 'error'; message: string };
export type ProviderStatus = { configured: boolean; provider: string; model: string };
export type PrintFont = 'mincho' | 'gothic' | 'maru';
export type PrintSettings = {
  title: string; date: string; showDate: boolean; margin: number; fontSize: number;
  fontFamily: PrintFont;
  lineHeight: number; pageNumbers: boolean; showSpeakers: boolean; speakerSpacing: number;
};
