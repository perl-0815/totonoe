import { speakerLines } from './speakers';

export type TranscriptBlock = {
  speaker?: string;
  paragraphs: string[];
};

/** Parse only visible speaker labels; never invent section headings or summarize text. */
export function parseTranscript(text: string): TranscriptBlock[] {
  const lines = speakerLines(text);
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

  for (const { text: line, label } of lines) {
    const trimmed = line.trim();
    if (!trimmed) { flushParagraph(); continue; }
    if (label) {
      flushBlock();
      block.speaker = label.name;
      if (label.rest) paragraph.push(label.rest);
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
