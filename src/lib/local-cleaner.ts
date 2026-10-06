import type { CleaningMode, CleaningOptions } from './types';

// Local cleanup deliberately cannot infer missing words, intentions, or topics.
// These limits also apply to the meeting and feedback modes.
const paragraphLength: Record<CleaningMode, number> = {
  clean: 360,
  readable: 220,
  interview: 280,
  feedback: 180,
  meeting: 260,
};

const knownSpeaker = /^(?:インタビュアー|インタビュア|インタビューアー|聞き手|話し手|参加者|回答者|質問者|先生|教授|講師|上司|学生|研究者|司会|進行役|担当者|発言者|話者|Speaker|Interviewer|Interviewee|Participant)(?:\s*[A-Za-zＡ-Ｚａ-ｚ0-9０-９一二三四五六七八九十]+)?$/i;
const notSpeaker = /^(?:注意|理由|結果|結論|目的|方法|日時|日付|時間|場所|参照|注|メモ|備考|課題|今後の課題|議題|次回|内容|予定|URL|TODO|https?|ftp)$/i;

function isSpeaker(name: string, hasColon: boolean): boolean {
  if (notSpeaker.test(name)) return false;
  if (knownSpeaker.test(name)) return true;
  if (/^(?:[^\s。！？!?：:「」『』]{1,15}(?:さん|氏|先生|教授|准教授)|[A-Za-zＡ-Ｚａ-ｚ])$/.test(name)) return true;
  return hasColon && (/^[\p{Script=Han}]{1,8}$/u.test(name) || /^[A-Z][a-z]+(?: [A-Z][a-z]+){0,2}$/.test(name));
}

/** Mask literal quotations, code, and URLs without running quadratic quote regexes. */
function protectLiterals(text: string): { text: string; restore: (value: string) => string } {
  let marker = '\uE000';
  while (text.includes(marker)) marker += '\uE000';
  const literals: string[] = [];
  const parts: string[] = [];
  const closing: Record<string, string> = { '「': '」', '『': '』', '“': '”', '"': '"', '`': '`' };
  const url = /(?:https?:\/\/|www\.)[^\s<>「」『』"“”]+/gy;
  let plainStart = 0;
  let index = 0;

  while (index < text.length) {
    let end = index;
    if (text[index] === 'h' || text[index] === 'w') {
      url.lastIndex = index;
      if (url.exec(text)) end = url.lastIndex;
    }
    if (end === index && closing[text[index]]) {
      const fence = text.startsWith('```', index) ? '```' : undefined;
      if (fence) {
        const next = text.indexOf(fence, index + 3);
        end = next < 0 ? text.length : next + 3;
      } else {
        const stack = [closing[text[index]]];
        end = index + 1;
        while (end < text.length && stack.length) {
          const char = text[end];
          if (char === '\\') { end += 2; continue; }
          if (char === stack[stack.length - 1]) stack.pop();
          else if (closing[char]) stack.push(closing[char]);
          end++;
        }
        end = Math.min(end, text.length);
      }
    }
    if (end > index) {
      parts.push(text.slice(plainStart, index), `${marker}${literals.length}${marker}`);
      literals.push(text.slice(index, end));
      index = end;
      plainStart = end;
    } else index++;
  }
  parts.push(text.slice(plainStart));
  const token = new RegExp(`${marker}(\\d+)${marker}`, 'g');
  return { text: parts.join(''), restore: (value) => value.replace(token, (_, number: string) => literals[Number(number)]) };
}

function removeFillers(text: string): string {
  // An explicit comma and a preceding sentence/speaker boundary are required.
  // Do not broaden these to bare agreement words ("ああ", "ええ", "うん")
  // or demonstratives ("その"). Kana alternatives change only recognition, not
  // the source text. Vowel runs never contain whitespace or the comma delimiter;
  // their length does not change whether a hesitation is recognized.
  const hesitation = [
    '[あア][ー〜～]+',
    '[えエ](?:[えエぇェー〜～]+[っッ]?|[っッ])[とト]',
    '[えエ][ー〜～]+',
    '[あア][のノ][ー〜～]*',
    '[そソ][のノ][ー〜～]+',
    '[まマ](?:[あアぁァ][ー〜～]*|[ー〜～]+)',
    '[うウ][ー〜～]+[んン](?:[ー〜～]*[とト])?',
    '[んン][ー〜～]+[とト]',
  ].join('|');
  // Preserve indentation before a chain, while removing spaces belonging to
  // removed fillers. A token always ends at a comma, so repetitions cannot
  // backtrack across token boundaries or consume meaningful following words.
  return text.replace(
    new RegExp(`(^|[\\r\\n。！？!?、,，:：;；])([ \\t\\u3000]*)(?:(?:${hesitation})[ \\t\\u3000]*[、,，][ \\t\\u3000]*)+`, 'gu'),
    '$1$2',
  );
}

function removeRestart(text: string, separator: string): string {
  // A short, immediately repeated unfinished subject/object is a clear restart.
  // Complete sentences and rhetorical repetitions ("それはそれは", "何度も")
  // are never collapsed. Adjacent and comma-separated restarts have independent
  // options, so neither checkbox silently enables the other operation.
  const pattern = new RegExp(
    `(^|[\\n。！？!?、,，:：][ \\t]*)([\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー]{1,18}(?:は|が|を|に|で|へ))(?:${separator}\\2)+(?=[\\p{L}\\p{N}])`,
    'gu',
  );
  return text.replace(pattern, (whole, boundary: string, phrase: string) => {
    if (!/\p{Script=Han}/u.test(phrase) || /^(?:これ|それ|あれ|どれ|誰|何|どこ|いつ|時|本当|実際|同じ)/u.test(phrase)) return whole;
    return boundary + phrase;
  });
}

function normalizePunctuation(text: string): string {
  return text
    // Numeric punctuation, including full-width numeric punctuation, stays as is.
    .replace(/([^0-9０-９])，[ \t]*(?=[^0-9０-９]|$)/gu, '$1、')
    .replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[,][ \t]*(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '$1、')
    .replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[.．](?=[ \t\n]|$)/gu, '$1。');
}

function writtenStyle(text: string): string {
  // A closed list prevents a broad "てる" rule from changing unrelated words.
  const verbs: Record<string, string> = {
    '使ってる': '使っている', '乗ってる': '乗っている', '思ってる': '思っている',
    '言ってる': '言っている', '見てる': '見ている', 'やってる': 'やっている',
    '持ってる': '持っている', '知ってる': '知っている', '考えてる': '考えている',
    '感じてる': '感じている', '待ってる': '待っている', '聞いてる': '聞いている',
    '読んでる': '読んでいる',
  };
  return text
    .replace(/使ってる|乗ってる|思ってる|言ってる|見てる|やってる|持ってる|知ってる|考えてる|感じてる|待ってる|聞いてる|読んでる/gu, (word) => verbs[word])
    // Avoid affirmative/exhortative uses such as "いいじゃない".
    .replace(/(重要|必要|問題|同じ|本当|普通|十分|無理|危険|簡単|特別|目的|理由|結果|予定|対象|正解|間違い|嘘|好み|好き|嫌い|そう)じゃない/gu, '$1ではない');
}

function formatSpeakers(text: string): string {
  return text.split('\n').map((line) => {
    const colon = line.match(/^[ \t]*([^：:\n]{1,30})[：:][ \t]*(.*)$/u);
    if (colon && isSpeaker(colon[1].trim(), true)) {
      return `${colon[1].trim()}：${colon[2] ? `\n${colon[2]}` : ''}`;
    }
    const name = line.trim();
    return isSpeaker(name, false) ? `${name}：` : line;
  }).join('\n');
}

function splitParagraphs(text: string, target: number): string {
  // Only add breaks at existing sentence endings. No guessed sentence boundaries,
  // split inside a quote/URL, joined speaker turns, or removed source characters.
  return text.split('\n').map((line) => {
    if (line.length <= target) return line;
    const parts: string[] = [];
    const contentEnd = line.trimEnd().length;
    let start = 0;
    for (let index = 0; index < line.length; index++) {
      if (index - start + 1 < target || !/[。！？!?]/u.test(line[index])) continue;
      // Keep expressive "!?" and the last sentence ending together.
      while (index + 1 < line.length && /[。！？!?]/u.test(line[index + 1])) index++;
      if (index + 1 < contentEnd) {
        parts.push(line.slice(start, index + 1));
        start = index + 1;
      }
    }
    parts.push(line.slice(start));
    return parts.join('\n\n');
  }).join('\n');
}

/** Pure, browser-compatible cleanup: no network, persistence, or interpretation. */
export function cleanLocally(text: string, mode: CleaningMode, options: CleaningOptions): string {
  if (!text) return text;
  const literal = protectLiterals(text);
  let result = literal.text;
  if (options.fixPunctuation || options.formatSpeakers || (options.splitParagraphs && !options.preserveOriginal)) {
    result = result.replace(/\r\n?/g, '\n');
  }
  if (options.removeFillers) result = removeFillers(result);
  if (options.removeRestarts) result = removeRestart(result, '[ \\t]*[、,，][ \\t]*');
  if (options.removeRepetitions) result = removeRestart(result, '');
  if (options.fixPunctuation) result = normalizePunctuation(result);
  if (options.writtenStyle && !options.preserveOriginal) result = writtenStyle(result);
  if (options.formatSpeakers) result = formatSpeakers(result);
  if (options.splitParagraphs && !options.preserveOriginal) result = splitParagraphs(result, paragraphLength[mode]);
  return literal.restore(result);
}
