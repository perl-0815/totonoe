import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLocally } from '../src/lib/local-cleaner';
import type { CleaningMode, CleaningOptions } from '../src/lib/types';

const off: CleaningOptions = {
  removeFillers: false, removeRestarts: false, removeRepetitions: false,
  fixPunctuation: false, splitParagraphs: false, formatSpeakers: false,
  writtenStyle: false, preserveOriginal: false,
};
const all: CleaningOptions = { ...off, removeFillers: true, removeRestarts: true,
  removeRepetitions: true, fixPunctuation: true, splitParagraphs: true,
  formatSpeakers: true, writtenStyle: true };
const run = (text: string, options: Partial<CleaningOptions>, mode: CleaningMode = 'readable') => cleanLocally(text, mode, { ...off, ...options });

test('all disabled options preserve the exact input in all five modes', () => {
  const source = '  参加者: えっと、使ってる。\r\n\r\n「言葉,そのまま.」\n\uE0000\uE000  ';
  for (const mode of ['clean', 'readable', 'interview', 'feedback', 'meeting'] as const) {
    assert.equal(run(source, {}, mode), source);
  }
  assert.equal(run('', all), '');
});

test('only delimited hesitation tokens are removed; hedges and ambiguous phrases remain', () => {
  const source = 'えーっと、あの、まあ、私は多分できるかなと思います。\nうーん、えっと、そうですね、なるほど。あの先生はまあまあです。まあ通知は残します。';
  assert.equal(run(source, { removeFillers: true }), '私は多分できるかなと思います。\nそうですね、なるほど。あの先生はまあまあです。まあ通知は残します。');
  assert.equal(run('すごい！うーん。えー？', { removeFillers: true }), 'すごい！うーん。えー？');
});

test('hesitation variants work at boundaries with Japanese and Latin commas', () => {
  const fillers = [
    'あー', 'あ〜', 'あ～', 'アー', 'ア〜',
    'えっと', 'えーと', 'ええと', 'えーっと', 'ええっと', 'えぇと', 'え〜っと',
    'エット', 'エート', 'エエト', 'エーット', 'エエット', 'エェト',
    'えー', 'エー', 'あの', 'あのー', 'あの〜', 'アノ', 'アノー',
    'そのー', 'その〜', 'ソノー', 'まあ', 'まあー', 'まぁ', 'まー', 'マア', 'マァ', 'マー',
    'うーん', 'ウーン', 'んーと', 'ンート', 'うーんと', 'ウーント', 'う〜んと',
  ];
  const boundaries = ['', '　', '\t ', '先の発言。', '先の発言、', '参加者：　', '\r\n　'];
  for (const filler of fillers) {
    for (const boundary of boundaries) {
      for (const comma of ['、', ',', '，']) {
        const source = `${boundary}${filler}${comma}　多分、この方法かなと思います。`;
        assert.equal(run(source, { removeFillers: true }), `${boundary}多分、この方法かなと思います。`, source);
      }
    }
  }
});

test('mixed filler chains preserve indentation, meaningful words, and turn boundaries', () => {
  const source = '　あー、　ええと ,\tそのー， んーと、あの先生の方法かな。\r\n参加者：　アー，エーット、はい、うーんと、使ってる。';
  assert.equal(run(source, { removeFillers: true }), '　あの先生の方法かな。\r\n参加者：　はい、使ってる。');
  assert.equal(run('あー、ええと、', { removeFillers: true }), '');
  assert.equal(run('あー、\n\nそのー、方法です。', { removeFillers: true }), '\n\n方法です。');
});

test('agreement, emphasis, demonstratives and incomplete boundaries remain intact', () => {
  const source = [
    'ああ、ええ、うん、はい、なるほど、そうですね、ちょっと、なんか、多分。',
    'アア、エエ、ウン、ハイ、ナルホド、ソウデスネ。',
    'あーだこうだ、その方法、あの先生、まあまあ、うんと、努力しました。',
    'その、方法です。あのー先生は来ます。あーと思いました。えと、干支の話です。',
    'メニューあー、選択肢えーと、名前アー、記号んーと。',
    'あー。あー！あー？ええと…そのー。んーと\nうーんと',
    '声を伸ばす：あーーーーー。えーーーーーと！',
  ].join('\n');
  assert.equal(run(source, { removeFillers: true }), source);
});

test('new fillers respect the off switch and preserve-original priorities', () => {
  const source = '　あー、ええと、使ってるかな。' + '重要じゃないかもしれない。'.repeat(30);
  for (const mode of ['clean', 'readable', 'interview', 'feedback', 'meeting'] as const) {
    assert.equal(run(source, {}, mode), source);
    assert.equal(run(source, { preserveOriginal: true }, mode), source);
    assert.equal(run(source, { ...all, preserveOriginal: true }, mode), source.replace('あー、ええと、', ''));
  }
  const fillerOnly = 'あー、ええと、そのー、んーと、残します。';
  assert.equal(run(fillerOnly, { ...all, removeFillers: false }), fillerOnly);
});

test('expanded fillers never edit quotations, code, URL paths or numeric literals', () => {
  const literals = '「あー、ええと、」『そのー、んーと、』“アー、”"あ〜、"`うーんと、`\n```\nあのー、あー、\n```\nhttps://example.com/あー、/ええと，?n=1,000.50\n09:30 1,000.50 -3.14 ３，０００ 2026/10/06';
  const source = `あー、${literals}\nうーんと、資料です。`;
  assert.equal(run(source, { removeFillers: true }), `${literals}\n資料です。`);
  assert.equal(run('「あー、' + 'あー、'.repeat(5000), { removeFillers: true }), '「あー、' + 'あー、'.repeat(5000));
});

test('long vowels retain previous recognition without an arbitrary length cutoff', () => {
  const source = 'えーーーーー、えーーーーーっと、あーーーーー、ええええええっと、その〜〜〜〜〜、内容です。';
  assert.equal(run(source, { removeFillers: true }), '内容です。');
});

test('filler chains and long candidates with or without delimiters stay efficient at 100,000 characters', { timeout: 1000 }, () => {
  const chain = 'あー、'.repeat(33_333) + '終';
  assert.equal(chain.length, 100_000);
  assert.equal(run(chain, { removeFillers: true }), '終');
  const longFiller = 'あ' + 'ー'.repeat(99_998) + '、';
  assert.equal(run(longFiller, { removeFillers: true }), '');
  for (const [start, end] of [['あ', ''], ['え', 'っと'], ['え', ''], ['う', 'んと'], ['その', '']]) {
    const noDelimiter = start + 'ー'.repeat(100_000 - start.length - end.length) + end;
    assert.equal(run(noDelimiter, { removeFillers: true }), noDelimiter);
  }
  const whitespace = '　'.repeat(99_996) + 'あー、終';
  assert.equal(run(whitespace, { removeFillers: true }), '　'.repeat(99_996) + '終');
});

test('quoted language, code and URLs are never rewritten', () => {
  const source = '「あの、使ってる。『重要じゃない』」と発言。\n“えっと、見てる”\n"えっと、乗ってる"\n```\n参加者: えっと、使ってる\n```\nhttps://example.com/使ってる?q=1,000.5';
  assert.equal(run(source, all), source);
  const unclosed = '「えっと、' + 'あの、'.repeat(10_000);
  assert.equal(run(unclosed, all), unclosed);
});

test('comma-separated restarts and adjacent duplicate fragments are independently controlled', () => {
  const source = '私は、私は使います。通知が通知が多いです。通知が、通知が、通知が多いかな。';
  assert.equal(run(source, { removeRestarts: true }), '私は使います。通知が通知が多いです。通知が多いかな。');
  assert.equal(run(source, { removeRepetitions: true }), '私は、私は使います。通知が多いです。通知が、通知が、通知が多いかな。');
  assert.equal(run(source, { removeRepetitions: true, removeRestarts: true }), '私は使います。通知が多いです。通知が多いかな。');
});

test('rhetorical repetitions, complete repeated sentences, and interjections are retained', () => {
  const source = 'それはそれは大変です。本当は、本当はやりたいです。今日は今日で忙しい。何度も何度も試しました。いい、いいですね。大事です。大事です。そうですね、なるほど。';
  assert.equal(run(source, { removeRestarts: true, removeRepetitions: true }), source);
});

test('punctuation corrections preserve numbers, URLs, times, negation and uncertainty', () => {
  const source = '多分,明日です. 09:30に1,000.50円と３，０００円、-3.14、10%、2026/10/06。https://example.com/a?x=1,000.5 絶対にしない。無理かもしれない。';
  const result = run(source, { fixPunctuation: true });
  assert.equal(result, '多分、明日です。 09:30に1,000.50円と３，０００円、-3.14、10%、2026/10/06。https://example.com/a?x=1,000.5 絶対にしない。無理かもしれない。');
});

test('written style uses narrow conversions and keeps hedges and negation', () => {
  const source = '多分使ってるかな。重要じゃないと思ってる。そうじゃないかもしれない。いいじゃない。あの先生はまあまあ。';
  assert.equal(run(source, { writtenStyle: true }), '多分使っているかな。重要ではないと思っている。そうではないかもしれない。いいじゃない。あの先生はまあまあ。');
  assert.equal(run('カクテルを持ってる。', { writtenStyle: true }), 'カクテルを持っている。');
});

test('speaker formatting keeps labels, speech, and existing turn order', () => {
  const source = 'インタビュアー: 普段は？\n\n参加者\n週に3回くらいです。\n田中：私は使います。\n09:30 に開始。\nhttps://example.com\n理由：差がある。';
  assert.equal(run(source, { formatSpeakers: true }), 'インタビュアー：\n普段は？\n\n参加者：\n週に3回くらいです。\n田中：\n私は使います。\n09:30 に開始。\nhttps://example.com\n理由：差がある。');
});

test('paragraph formatting only adds breaks at complete sentence boundaries', () => {
  const source = 'この観察結果はまだ確定していません。'.repeat(30);
  const result = run(source, { splitParagraphs: true });
  assert.ok(result.includes('\n\n'));
  assert.equal(result.replaceAll('\n\n', ''), source);
  assert.ok(result.split('\n\n').every((paragraph) => paragraph.endsWith('。')));
  assert.equal(run('長'.repeat(1000), { splitParagraphs: true }), '長'.repeat(1000));
  assert.equal(run(`「${source}」`, { splitParagraphs: true }), `「${source}」`);
});

test('all modes preserve content and order while setting conservative paragraph lengths', () => {
  const source = '進捗は少し遅れています。'.repeat(70);
  const counts: number[] = [];
  for (const mode of ['clean', 'readable', 'interview', 'feedback', 'meeting'] as const) {
    const result = run(source, { splitParagraphs: true }, mode);
    assert.equal(result.replaceAll('\n\n', ''), source);
    counts.push(result.split('\n\n').length);
  }
  assert.ok(new Set(counts).size >= 3);
});

test('preserve original overrides written style and extra paragraph boundaries', () => {
  const source = 'えっと、私は使ってるかな。' + '重要じゃないかもしれない。'.repeat(40);
  const result = run(source, { ...all, preserveOriginal: true });
  assert.equal(result, source.replace('えっと、', ''));
});

test('cleanup remains stable on a second pass', () => {
  const source = '参加者: えっと、私は、私は多分使ってるかな。\n「なるほど、そうですね」\nあの先生は重要じゃないと言ってる。';
  const first = run(source, all);
  assert.equal(run(first, all), first);
});

test('100,000 characters and many unclosed quote markers finish without losing text', () => {
  const source = '観察はまだ終わっていません。'.repeat(8000).slice(0, 100_000);
  const result = run(source, all);
  assert.equal(result.replaceAll('\n\n', ''), source);
  const markers = '「'.repeat(100_000);
  assert.equal(run(markers, all), markers);
});
