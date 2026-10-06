import type { CleaningMode, CleaningOptions } from './types';

export const MAX_CHARACTERS = 100_000;
export const MODES: { id: CleaningMode; label: string; description: string }[] = [
  { id: 'clean', label: 'ケバ取り', description: 'フィラーや不要な言い淀みを取り除き、話し方はそのまま残します。' },
  { id: 'readable', label: '読みやすく整文', description: '意味やニュアンスを保ちながら、句読点・改行・文章のつながりを整えます。' },
  { id: 'interview', label: 'インタビュー', description: '質問と回答が読みやすいように、話者ごとに発言を整えます。' },
  { id: 'feedback', label: 'フィードバック', description: '指摘の意味や温度感を残し、読み返しやすい段落に整えます。' },
  { id: 'meeting', label: '議事録', description: '発言の順序と内容を残したまま、話者ごとに整えます。要約はしません。' },
];
export function optionsForMode(mode: CleaningMode): CleaningOptions {
  return { removeFillers: true, removeRestarts: true, removeRepetitions: true,
    fixPunctuation: mode !== 'clean', splitParagraphs: mode !== 'clean',
    formatSpeakers: true, writtenStyle: mode !== 'clean', preserveOriginal: false };
}
export const OPTION_LABELS: { id: keyof CleaningOptions; label: string; note?: string }[] = [
  { id: 'removeFillers', label: 'フィラーを取り除く' },
  { id: 'removeRestarts', label: '不要な言い直しを整理する' },
  { id: 'removeRepetitions', label: '明らかな重複を取り除く' },
  { id: 'fixPunctuation', label: '句読点を補正する' },
  { id: 'splitParagraphs', label: '長い発言を段落に分ける' },
  { id: 'formatSpeakers', label: '話者名を整える' },
  { id: 'writtenStyle', label: '口語を少しだけ文章語にする' },
  { id: 'preserveOriginal', label: '原文を最大限維持する', note: 'ほかの設定より優先し、編集を最小限にします。' },
];
export const SAMPLE_TEXT = `インタビュアー：
えっと、普段このアプリってどんなときに使いますか？

参加者：
そうですね、まあ、電車に乗ってるときとか、寝る前とかですかね。
あ、でも最近は昼休みとかにも結構見ます。

インタビュアー：
なるほど。えー、使っていて困ったこととかあります？

参加者：
うーん、まあ通知がちょっと多いかなって思います。
重要じゃない通知も結構来るので。`;
