import assert from 'node:assert/strict';
import test from 'node:test';
import { listSpeakers, replaceSpeakers, speakerLines, validateSpeakerName } from '../src/lib/speakers';
import { parseTranscript, transcriptToMarkdown } from '../src/lib/print';

test('speaker counts include only labels in first-appearance order across numbering formats', () => {
  const text = '話者1：最初です。\n話者 1: 次です。\n話者１\n全角です。\nSpeaker 1: Yes.\nSpeaker_00\nHello.\n話者1：本文に話者1とSpeaker_00が登場します。';
  assert.deepEqual(listSpeakers(text), [
    { name: '話者1', count: 2 }, { name: '話者 1', count: 1 }, { name: '話者１', count: 1 },
    { name: 'Speaker 1', count: 1 }, { name: 'Speaker_00', count: 1 },
  ]);
  assert.deepEqual(parseTranscript(text).map(block => block.speaker), ['話者1', '話者 1', '話者１', 'Speaker 1', 'Speaker_00', '話者1']);
});

test('replacement keeps indentation, trailing spaces, inline body, colons and mixed newlines exactly', () => {
  const text = '\t話者1  : \t本文には話者1も登場。\r\n\r\n　話者10：他の発言。\r  話者1\t \r\n別の発言。\n';
  const result = replaceSpeakers(text, new Map([['話者1', '山田さん']]));
  assert.equal(result.count, 2);
  assert.equal(result.text, '\t山田さん  : \t本文には話者1も登場。\r\n\r\n　話者10：他の発言。\r  山田さん：\t \r\n別の発言。\n');
  assert.deepEqual(listSpeakers(result.text), [{ name: '山田さん', count: 2 }, { name: '話者10', count: 1 }]);
});

test('replacement does not cascade, so name swaps, chains and merges preserve every turn', () => {
  const source = '話者1：Aの発言。\n話者2：Bの発言。\n話者1：再びA。';
  assert.equal(replaceSpeakers(source, new Map([['話者1', '話者2'], ['話者2', '話者1']])).text, '話者2：Aの発言。\n話者1：Bの発言。\n話者2：再びA。');
  assert.equal(replaceSpeakers(source, new Map([['話者1', '話者2'], ['話者2', '山田さん']])).text, '話者2：Aの発言。\n山田さん：Bの発言。\n話者2：再びA。');
  const merged = replaceSpeakers(source, new Map([['話者1', '山田さん'], ['話者2', '山田さん']]));
  assert.equal(merged.count, 3);
  assert.deepEqual(parseTranscript(merged.text), [
    { speaker: '山田さん', paragraphs: ['Aの発言。'] }, { speaker: '山田さん', paragraphs: ['Bの発言。'] }, { speaker: '山田さん', paragraphs: ['再びA。'] },
  ]);
});

test('renamed standalone labels remain printable even when the replacement is not a known bare label', () => {
  const result = replaceSpeakers('話者1\n一つ目です。\n\n話者2\n二つ目です。', new Map([['話者1', '山田'], ['話者2', 'Alice Smith']]));
  assert.equal(result.text, '山田：\n一つ目です。\n\nAlice Smith：\n二つ目です。');
  assert.deepEqual(parseTranscript(result.text), [
    { speaker: '山田', paragraphs: ['一つ目です。'] }, { speaker: 'Alice Smith', paragraphs: ['二つ目です。'] },
  ]);
  assert.equal(transcriptToMarkdown(result.text), '**山田**\n\n一つ目です。\n\n**Alice Smith**\n\n二つ目です。');
});

test('explicit names and subsequent bare occurrences use the exact same boundary as print', () => {
  const source = '田中：発言です。\n\n田中\n再び発言。\n\n田中について説明します。';
  const result = replaceSpeakers(source, new Map([['田中', '山田さん']]));
  assert.equal(result.count, 2);
  assert.equal(result.text, '山田さん：発言です。\n\n山田さん：\n再び発言。\n\n田中について説明します。');
});

test('URLs, times, numbered items and reserved headings remain unchanged', () => {
  const text = 'https://example.com/話者1\nURL：https://example.com\n09:30 に開始。\n１２：番号です。\n結果：差が出ました。\n理由：条件が違います。\n注意：話者1と話者10の発言です。\n今後の課題\n話者1について話します。';
  assert.deepEqual(listSpeakers(text), []);
  assert.deepEqual(replaceSpeakers(text, new Map([['話者1', '山田さん']])), { text, count: 0 });
  assert.deepEqual(parseTranscript(text), [{ paragraphs: [text] }]);
});

test('empty, identity and unmatched replacements leave even bare labels untouched', () => {
  for (const source of ['', '話者1\r\n本文です。\r\n', '名前のない本文です。']) {
    assert.deepEqual(replaceSpeakers(source, new Map()), { text: source, count: 0 });
    assert.deepEqual(replaceSpeakers(source, new Map([['話者1', '話者1']])), { text: source, count: 0 });
    assert.deepEqual(replaceSpeakers(source, new Map([['先生', '山田さん']])), { text: source, count: 0 });
  }
});

test('invalid replacement names fail before any partial change; valid names are trimmed', () => {
  for (const name of ['', '  ', '山田：', '山田\n', '山田\r佐藤', 'a'.repeat(31), '09', '注意', 'https', '山田/佐藤']) {
    assert.equal(typeof validateSpeakerName(name), 'string');
    assert.throws(() => replaceSpeakers('話者1：A。\n話者2：B。', new Map([['話者1', '山田'], ['話者2', name]])));
  }
  for (const name of ['山田さん', '佐藤', 'Alice Smith', 'O\'Brien', '話者１', '話者 1', 'Speaker_00', '  山田さん  ']) {
    assert.equal(validateSpeakerName(name), null);
  }
  assert.equal(replaceSpeakers('話者1：本文。', new Map([['話者1', '  山田さん  ']])).text, '山田さん：本文。');
});

test('100,000-character input preserves all source speech and line endings', () => {
  const unit = '話者1：これは話者1についての発言です。\r\n話者10：別の発言です。\r\n';
  const text = unit.repeat(Math.floor(100_000 / unit.length));
  const lines = speakerLines(text);
  assert.equal(lines.map(line => line.text + line.ending).join(''), text);
  const result = replaceSpeakers(text, new Map([['話者1', '山田さん']]));
  assert.equal(result.count, text.split(unit).length - 1);
  assert.equal(result.text, text.replaceAll('話者1：', '山田さん：'));
  assert.deepEqual(parseTranscript(result.text).map(block => block.paragraphs), parseTranscript(text).map(block => block.paragraphs));
});

for (const ending of ['\u0085', '\u2028', '\u2029']) {
  test(`Unicode U+${ending.codePointAt(0)!.toString(16).toUpperCase()} separates speaker labels throughout a long transcript`, () => {
    const intro = '話者1：最初の発言です。\r\n話者10：次の発言です。\n';
    const unit = `\t話者1  : 本文に話者1と話者10が登場します。🦊${ending}　話者10\t${ending}別の発言です。${ending}`;
    const repetitions = Math.floor((100_000 - intro.length) / unit.length);
    const text = intro + unit.repeat(repetitions);
    const expected = intro.replace('話者1：', '田中：').replace('話者10：', '佐藤：')
      + `\t田中  : 本文に話者1と話者10が登場します。🦊${ending}　佐藤：\t${ending}別の発言です。${ending}`.repeat(repetitions);

    assert.deepEqual(listSpeakers(text), [{ name: '話者1', count: repetitions + 1 }, { name: '話者10', count: repetitions + 1 }]);
    assert.equal(speakerLines(text).map(line => line.text + line.ending).join(''), text);
    assert.deepEqual(replaceSpeakers(text, new Map([['話者1', '田中'], ['話者10', '佐藤']])), { text: expected, count: (repetitions + 1) * 2 });
    assert.deepEqual(parseTranscript(expected).map(block => block.speaker), Array.from({ length: repetitions + 1 }, () => ['田中', '佐藤']).flat());
    assert.deepEqual(parseTranscript(expected).map(block => block.paragraphs), parseTranscript(text).map(block => block.paragraphs));
  });
}

test('mixed Unicode and conventional line endings keep exact offsets and support repeated renames', () => {
  const text = '話者1：最初です。\r\n話者2：次です。\u2028話者1\u2029本文に話者1と話者2が登場します。🦊\u0085話者2: 続きです。\r話者1：最後です。\n';
  const result = replaceSpeakers(text, new Map([['話者1', '田中'], ['話者2', '佐藤']]));
  assert.equal(result.count, 5);
  assert.equal(result.text, '田中：最初です。\r\n佐藤：次です。\u2028田中：\u2029本文に話者1と話者2が登場します。🦊\u0085佐藤: 続きです。\r田中：最後です。\n');
  assert.deepEqual(listSpeakers(result.text), [{ name: '田中', count: 3 }, { name: '佐藤', count: 2 }]);
  const swapped = replaceSpeakers(result.text, new Map([['田中', '佐藤'], ['佐藤', '田中']]));
  assert.equal(swapped.count, 5);
  assert.equal(swapped.text, '佐藤：最初です。\r\n田中：次です。\u2028佐藤：\u2029本文に話者1と話者2が登場します。🦊\u0085田中: 続きです。\r佐藤：最後です。\n');
});

test('Unicode line breaks in replacement names are rejected before applying any change', () => {
  for (const ending of ['\u0085', '\u2028', '\u2029']) {
    for (const name of [`${ending}山田`, `山${ending}田`, `山田${ending}`]) {
      assert.equal(validateSpeakerName(name), '話者名にコロンや改行は使えません。');
      assert.throws(() => replaceSpeakers('話者1：最初です。\n話者2：次です。', new Map([['話者1', '田中'], ['話者2', name]])), /改行/);
    }
  }
});
