import { CleaningError } from './errors';

export const CHUNK_CHARACTERS = 4_500;
export type TranscriptChunk = {
  text: string;
  start: number;
  end: number;
  continuationSpeaker?: string;
};

// Requiring a short, non-numeric label avoids treating timestamps and URLs as speakers.
function speakerStarts(text: string) {
  return [...text.matchAll(/^[ \t]*([^\n\r:：]{1,32})[:：][ \t]*/gm)]
    .filter((match) => !/^(?:\d[\d:. ]*|https?|ftp)$/i.test(match[1].trim()))
    .map((match) => ({ index: match.index, name: match[1].trim() }));
}

function piecesAt(text: string, offsets: number[]): string[] {
  const points = [0, ...offsets.filter((point) => point > 0 && point < text.length), text.length];
  return points.slice(0, -1).map((start, index) => text.slice(start, points[index + 1]));
}

function sentencePieces(text: string): string[] {
  const offsets = [...text.matchAll(/(?:[。！？!?][」』”"’']*|\.(?=\s|$))[ \t]*(?:\r?\n[ \t]*)*/g)]
    .map((match) => match.index + match[0].length);
  return piecesAt(text, offsets);
}

/** No overlap, trimming or normalization: concatenating chunk.text reproduces the input. */
export function splitTranscript(text: string, limit = CHUNK_CHARACTERS): TranscriptChunk[] {
  if (!Number.isInteger(limit) || limit < 32) throw new Error('Invalid chunk limit');
  if (!text) return [];
  const speakers = speakerStarts(text);
  const turns = piecesAt(text, speakers.map((speaker) => speaker.index));
  const units = turns.flatMap((turn) => {
    if (turn.length <= limit) return [turn];
    const breaks = [...turn.matchAll(/\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*/g)]
      .map((match) => match.index + match[0].length);
    return piecesAt(turn, breaks).flatMap((paragraph) => {
      if (paragraph.length <= limit) return [paragraph];
      return sentencePieces(paragraph);
    });
  });

  if (units.some((unit) => unit.length > limit)) {
    throw new CleaningError(
      `句読点や段落のない長い文章が含まれています。${limit.toLocaleString('ja-JP')}文字以内を目安に、文の切れ目に句点や空行を追加してください。`,
      422,
    );
  }

  const chunks: TranscriptChunk[] = [];
  let pending = '';
  let offset = 0;
  function flush() {
    if (!pending) return;
    const previousSpeaker = speakers.findLast((speaker) => speaker.index < offset);
    const startsWithSpeaker = speakers.some((speaker) => speaker.index === offset);
    chunks.push({
      text: pending, start: offset, end: offset + pending.length,
      ...(!startsWithSpeaker && previousSpeaker ? { continuationSpeaker: previousSpeaker.name } : {}),
    });
    offset += pending.length;
    pending = '';
  }
  for (const unit of units) {
    if (pending.length + unit.length > limit) flush();
    pending += unit;
  }
  flush();
  return chunks;
}
