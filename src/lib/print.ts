export type TranscriptBlock = {
  speaker?: string;
  paragraphs: string[];
};

const knownSpeaker = /^(?:インタビュアー|インタビュア|インタビューアー|聞き手|話し手|参加者|回答者|質問者|先生|教授|講師|上司|学生|研究者|司会|進行役|担当者|発言者|話者|Speaker|Interviewer|Interviewee|Participant)(?:\s*[A-Za-zＡ-Ｚａ-ｚ0-9０-９一二三四五六七八九十]+)?$/i;
const namedSpeaker = /^(?:[^\s。！？!?：:]{1,15}(?:さん|氏|先生|教授|准教授)|[A-Za-zＡ-Ｚａ-ｚ]\s*)$/;
const notSpeaker = /^(?:注意|理由|結果|結論|目的|方法|日時|日付|時間|場所|参照|注|メモ|備考|課題|今後の課題|議題|次回|内容|予定|URL|TODO|https?|ftp)$/i;

function colonSpeaker(line: string): { speaker: string; rest: string } | undefined {
  const match = line.match(/^\s*([^：:\n]{1,30})[：:]\s*(.*)$/u);
  if (!match) return;
  const name = match[1].trim();
  // A clock time, URL, sentence, or numbered item is not a speaker label.
  if (notSpeaker.test(name) || /^[\d０-９]+$/.test(name) || /[。！？!?/]/.test(name)) return;
  const likelyName = knownSpeaker.test(name) || namedSpeaker.test(name) || /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・\s]{1,12}$/u.test(name) || /^[A-Za-z][A-Za-z .'-]{0,24}$/.test(name);
  if (!likelyName) return;
  return { speaker: name, rest: match[2] };
}

/** Parse only visible speaker labels; never invent section headings or summarize text. */
export function parseTranscript(text: string): TranscriptBlock[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const explicitNames = new Set(lines.map(colonSpeaker).filter(Boolean).map((item) => item!.speaker));
  const blocks: TranscriptBlock[] = [];
  let block: TranscriptBlock = { paragraphs: [] };
  let paragraph: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length) block.paragraphs.push(paragraph.join('\n'));
    paragraph = [];
  };
  const flushBlock = () => {
    flushParagraph();
    if (block.speaker || block.paragraphs.length) blocks.push(block);
    block = { paragraphs: [] };
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) { flushParagraph(); continue; }
    const colon = colonSpeaker(line);
    const standalone = knownSpeaker.test(trimmed) || namedSpeaker.test(trimmed) || explicitNames.has(trimmed);
    if (colon || standalone) {
      flushBlock();
      block.speaker = colon?.speaker ?? trimmed;
      if (colon?.rest) paragraph.push(colon.rest);
    } else {
      paragraph.push(line);
    }
  }
  flushBlock();
  return blocks;
}

export function transcriptToMarkdown(text: string): string {
  return parseTranscript(text).map(({ speaker, paragraphs }) => {
    const label = speaker ? `**${speaker.replace(/[\\*_`\[\]]/g, '\\$&')}**` : '';
    return [label, paragraphs.join('\n\n')].filter(Boolean).join('\n\n');
  }).join('\n\n');
}

export type PrintFragment = {
  id: string;
  speaker?: string;
  text: string;
  startsBlock: boolean;
};

export function transcriptFragments(text: string, showSpeakers: boolean): PrintFragment[] {
  return parseTranscript(text).flatMap((block, blockIndex) => {
    const paragraphs = block.paragraphs.length ? block.paragraphs : [''];
    return paragraphs.map((paragraph, paragraphIndex) => ({
      id: `${blockIndex}-${paragraphIndex}`,
      speaker: showSpeakers && paragraphIndex === 0 ? block.speaker : undefined,
      text: paragraph,
      startsBlock: paragraphIndex === 0 && blockIndex > 0,
    }));
  });
}

/** Favor complete sentences when a paragraph itself is longer than one page. */
export function preferredSplit(text: string, maximumCodePoints: number): number {
  const characters = Array.from(text);
  const maximum = Math.min(characters.length, Math.max(1, maximumCodePoints));
  if (maximum >= characters.length) return characters.length;
  for (let index = maximum - 1; index >= Math.floor(maximum * 0.6); index--) {
    if (/[。！？!?\n]/.test(characters[index])) return index + 1;
  }
  return maximum;
}
