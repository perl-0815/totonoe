export class CleaningError extends Error {
  constructor(message: string, public readonly status = 500) {
    super(message);
    this.name = 'CleaningError';
  }
}

export function publicError(error: unknown): string {
  if (error instanceof CleaningError) return error.message;
  if (error instanceof Error && error.name === 'TimeoutError') {
    return '処理が時間内に完了しませんでした。少し短い文章で、もう一度お試しください。';
  }
  if (error instanceof Error && error.name === 'AbortError') return '処理を中止しました。';
  return '文章を整えられませんでした。接続を確認して、もう一度お試しください。';
}
