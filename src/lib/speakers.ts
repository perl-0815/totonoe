export type SpeakerCount = { name: string; count: number };

export type SpeakerLabel = {
  name: string;
  /** Absolute UTF-16 offsets of the name alone, excluding indentation and spaces. */
  start: number;
  end: number;
  hasColon: boolean;
  /** Inline speech after a colon, with leading spacing removed for the print parser. */
  rest: string;
};

export type SpeakerLine = {
  text: string;
  ending: string;
  start: number;
  label?: SpeakerLabel;
};

const knownSpeaker = /^(?:インタビュアー|インタビュア|インタビューアー|聞き手|話し手|参加者|回答者|質問者|先生|教授|講師|上司|学生|研究者|司会|進行役|担当者|発言者|話者|Speaker|Interviewer|Interviewee|Participant)(?:[\s_]*[A-Za-zＡ-Ｚａ-ｚ0-9０-９一二三四五六七八九十]+)?$/i;
const namedSpeaker = /^(?:[^\s。！？!?：:]{1,15}(?:さん|氏|先生|教授|准教授)|[A-Za-zＡ-Ｚａ-ｚ]\s*)$/;
const notSpeaker = /^(?:注意|理由|結果|結論|目的|方法|日時|日付|時間|場所|参照|注|メモ|備考|課題|今後の課題|議題|次回|内容|予定|URL|TODO|https?|ftp)$/i;
const nameDelimiter = /[：:\r\n\u0085\u2028\u2029]/u;

function isColonName(name: string): boolean {
  // Preserve the print parser's conservative boundary: no clock, URL, sentence or heading.
  if (!name || Array.from(name).length > 30 || notSpeaker.test(name) || /^[\d０-９]+$/.test(name) || nameDelimiter.test(name) || /[。！？!?/]/u.test(name)) return false;
  return knownSpeaker.test(name) || namedSpeaker.test(name)
    || /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・\s]{1,12}$/u.test(name)
    || /^[A-Za-z][A-Za-z .'-]{0,24}$/.test(name);
}

function colonLabel(line: string, offset: number): SpeakerLabel | undefined {
  const colon = line.search(/[：:]/u);
  if (colon < 0) return;
  const prefix = line.slice(0, colon);
  const name = prefix.trim();
  if (!isColonName(name)) return;
  const leading = prefix.length - prefix.trimStart().length;
  return { name, start: offset + leading, end: offset + leading + name.length, hasColon: true, rest: line.slice(colon + 1).trimStart() };
}

/** Shared recognition for print, lists and replacement. Original line endings are retained. */
export function speakerLines(text: string): SpeakerLine[] {
  // Pasted transcripts can contain Unicode next-line, line and paragraph separators.
  // Keep the original separators so replacement offsets never normalize the source.
  const parts = text.split(/(\r\n|[\r\n\u0085\u2028\u2029])/u);
  const lines: SpeakerLine[] = [];
  const explicitNames = new Set<string>();
  let offset = 0;
  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index];
    const ending = parts[index + 1] ?? '';
    const label = colonLabel(line, offset);
    if (label) explicitNames.add(label.name);
    lines.push({ text: line, ending, start: offset, label });
    offset += line.length + ending.length;
  }
  for (const line of lines) {
    if (line.label) continue;
    const name = line.text.trim();
    if (knownSpeaker.test(name) || namedSpeaker.test(name) || explicitNames.has(name)) {
      const leading = line.text.length - line.text.trimStart().length;
      line.label = { name, start: line.start + leading, end: line.start + leading + name.length, hasColon: false, rest: '' };
    }
  }
  return lines;
}

/** Speaker names appear in source order; occurrences in spoken text are not counted. */
export function listSpeakers(text: string): SpeakerCount[] {
  const counts = new Map<string, SpeakerCount>();
  for (const { label } of speakerLines(text)) {
    if (!label) continue;
    const existing = counts.get(label.name);
    if (existing) existing.count += 1;
    else counts.set(label.name, { name: label.name, count: 1 });
  }
  return [...counts.values()];
}

/** Null means the trimmed name can safely round-trip through the print parser. */
export function validateSpeakerName(name: string): string | null {
  if (nameDelimiter.test(name)) return '話者名にコロンや改行は使えません。';
  const trimmed = name.trim();
  if (!trimmed) return '話者名を入力してください。';
  if (Array.from(trimmed).length > 30) return '話者名は30文字以内で入力してください。';
  if (!isColonName(trimmed)) return '日本語・英字の名前や「話者1」のようなラベルを入力してください。数字だけの名前や「注意」などの見出しは使えません。';
  return null;
}

/**
 * Simultaneous label-only replacement: swaps and merges cannot cascade into later names.
 * Body text, whitespace, existing colons and line endings are copied byte-for-byte.
 * Renamed standalone labels gain a full-width colon, making arbitrary accepted names
 * distinguishable from body text on future parsing and printing.
 */
export function replaceSpeakers(text: string, replacements: ReadonlyMap<string, string>): { text: string; count: number } {
  const names = new Map<string, string>();
  for (const [before, after] of replacements) {
    const error = validateSpeakerName(after);
    if (error) throw new Error(error);
    names.set(before, after.trim());
  }
  const pieces: string[] = [];
  let cursor = 0;
  let count = 0;
  for (const { label } of speakerLines(text)) {
    if (!label) continue;
    const replacement = names.get(label.name);
    if (replacement === undefined || replacement === label.name) continue;
    pieces.push(text.slice(cursor, label.start), replacement, label.hasColon ? '' : '：');
    cursor = label.end;
    count += 1;
  }
  if (count === 0) return { text, count };
  pieces.push(text.slice(cursor));
  return { text: pieces.join(''), count };
}
