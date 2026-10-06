import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTranscript, preferredSplit, transcriptFragments, transcriptToMarkdown } from '../src/lib/print';

test('print parser preserves paragraphs and alternating speakers', () => {
  const parsed = parseTranscript('インタビュアー：\n普段は？\n\n参加者\n週に3回くらいです。\n仕事のあとです。\n\n最近は昼も使います。');
  assert.deepEqual(parsed, [
    { speaker: 'インタビュアー', paragraphs: ['普段は？'] },
    { speaker: '参加者', paragraphs: ['週に3回くらいです。\n仕事のあとです。', '最近は昼も使います。'] },
  ]);
});

test('inline named speakers, CRLF, and later standalone names work', () => {
  assert.deepEqual(parseTranscript('田中：考察を追加します。\r\n\r\n佐藤: 根拠も示します。\r\n\r\n田中\r\n分かりました。'), [
    { speaker: '田中', paragraphs: ['考察を追加します。'] },
    { speaker: '佐藤', paragraphs: ['根拠も示します。'] },
    { speaker: '田中', paragraphs: ['分かりました。'] },
  ]);
});

test('ordinary headings, clocks, and URLs remain visible text', () => {
  const text = '今後の課題\n09:30 に開始。\nhttps://example.com\nこの結果は重要です。理由：差が大きいためです。';
  assert.deepEqual(parseTranscript(text), [{ paragraphs: [text] }]);
});

test('hiding speaker labels preserves colon headings and their punctuation', () => {
  const body = '結果：違いがありました。\n理由：条件が異なります。\n結論：継続して確認します。\n課題：比較条件を追加する。\n今後の課題：長期観察。\n議題：次回について。';
  const fragments = transcriptFragments(body, false);
  assert.equal(fragments.map((part) => part.text).join('\n\n'), body);
  assert.ok(fragments.every((part) => !part.speaker));
});

test('hiding labels never removes the spoken text, including very long text', () => {
  const body = 'この結果について検討します。'.repeat(8000);
  const fragments = transcriptFragments(`先生：\n${body}\n\n根拠は後述します。`, false);
  assert.equal(fragments.map((part) => part.text).join('\n\n'), `${body}\n\n根拠は後述します。`);
  assert.ok(fragments.every((part) => !part.speaker));
});

test('page split retains every character across sentence and hard breaks', () => {
  for (const source of ['最初の文です。次の文もあります。最後です。', '長'.repeat(120), '😀あいうえお'.repeat(30)]) {
    let remaining = Array.from(source);
    const pieces: string[] = [];
    while (remaining.length) {
      const count = preferredSplit(remaining.join(''), 13);
      assert.ok(count > 0 && count <= 13);
      pieces.push(remaining.slice(0, count).join(''));
      remaining = remaining.slice(count);
    }
    assert.equal(pieces.join(''), source);
  }
});

test('Markdown export labels speakers without changing spoken paragraphs', () => {
  assert.equal(transcriptToMarkdown('先生：\n結果は面白いです。\n\n考察を追加してください。'), '**先生**\n\n結果は面白いです。\n\n考察を追加してください。');
  assert.deepEqual(parseTranscript(''), []);
});
