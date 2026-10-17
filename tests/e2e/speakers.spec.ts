import { expect, test, type Page } from '@playwright/test';

const sourceName = '文字起こしの原文';
const resultName = '整形後の文章。直接編集できます';
const sourceText = '話者1：\n話者1と話者10の意見を比べました。\n\n話者10：\n確認を続けます。';

async function enterSource(page: Page, text = sourceText) {
  await page.goto('/');
  await page.getByRole('textbox', { name: sourceName }).fill(text);
}

async function cleanSource(page: Page, text = sourceText) {
  await enterSource(page, text);
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  await expect(page.getByRole('textbox', { name: resultName })).toBeVisible();
}

async function openNames(page: Page) {
  await page.getByRole('button', { name: '話者名を置換', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '話者名を置換', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function rename(page: Page, changes: Record<string, string>) {
  const dialog = await openNames(page);
  for (const [before, after] of Object.entries(changes)) {
    await dialog.getByRole('textbox', { name: `${before} の変更後の名前`, exact: true }).fill(after);
  }
  await dialog.getByRole('button', { name: 'まとめて置換', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test('speaker labels are renamed across both editors without replacing body mentions or longer names', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await cleanSource(page);
  const result = page.getByRole('textbox', { name: resultName });
  const edited = `${sourceText}\n\n先生：\n手動で追加した発言です。`;
  await result.fill(edited);
  const dialog = await openNames(page);
  // The result-only speaker belongs in the same operation as the source speakers.
  await expect(dialog.getByRole('textbox', { name: '話者1 の変更後の名前', exact: true })).toHaveValue('話者1');
  await expect(dialog.getByRole('textbox', { name: '話者10 の変更後の名前', exact: true })).toHaveValue('話者10');
  await expect(dialog.getByRole('textbox', { name: '先生 の変更後の名前', exact: true })).toHaveValue('先生');
  await dialog.getByRole('textbox', { name: '話者1 の変更後の名前', exact: true }).fill('聞き手');
  await dialog.getByRole('textbox', { name: '先生 の変更後の名前', exact: true }).fill('指導者');
  await dialog.getByRole('button', { name: 'まとめて置換', exact: true }).click();
  const expectedSource = '聞き手：\n話者1と話者10の意見を比べました。\n\n話者10：\n確認を続けます。';
  const expectedResult = `${expectedSource}\n\n指導者：\n手動で追加した発言です。`;
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(expectedSource);
  await expect(result).toHaveValue(expectedResult);
  await page.getByRole('button', { name: 'コピー', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedResult);
  await page.getByRole('button', { name: '印刷プレビュー', exact: true }).click();
  await expect(page.getByRole('button', { name: '印刷する', exact: true })).toBeEnabled();
  expect(await page.locator('.print-pages .print-fragment h2').allTextContents()).toEqual(['聞き手', '話者10', '指導者']);
  await expect(page.locator('.print-pages')).toContainText('話者1と話者10の意見を比べました。');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '置換を元に戻す', exact: true }).click();
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(sourceText);
  await expect(result).toHaveValue(edited);
  await expect(page.getByRole('button', { name: '置換を元に戻す', exact: true })).toBeHidden();
});

test('long transcripts with mixed Unicode line breaks are renamed in full, copied and undone', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const intro = '話者1：最初です。\n話者10：次です。\n';
  const unit = '話者1：本文に話者1と話者10が登場します。🦊\u2028話者10：次の発言です。\u2029\u0085';
  const repetitions = Math.floor((100_000 - intro.length) / unit.length);
  const source = intro + unit.repeat(repetitions);
  await cleanSource(page, source);
  const result = page.getByRole('textbox', { name: resultName });
  const generated = await result.inputValue();
  const renamed = (text: string) => text.replaceAll('話者1：', '田中：').replaceAll('話者10：', '佐藤：');

  const dialog = await openNames(page);
  for (const [before, after] of [['話者1', '田中'], ['話者10', '佐藤']]) {
    const row = dialog.locator('.speaker-row').filter({ has: page.getByRole('textbox', { name: `${before} の変更後の名前`, exact: true }) });
    await expect(row.locator('.speaker-before small')).toHaveText(`原文 ${repetitions + 1}件 · 整形後 ${repetitions + 1}件`);
    await row.getByRole('textbox').fill(after);
  }
  await dialog.getByRole('button', { name: 'まとめて置換', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(renamed(source));
  await expect(result).toHaveValue(renamed(generated));
  await expect(page.locator('.edited-label, .stale-note')).toHaveCount(0);
  await page.getByRole('button', { name: 'コピー', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(renamed(generated));

  await page.getByRole('button', { name: '置換を元に戻す', exact: true }).click();
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(source);
  await expect(result).toHaveValue(generated);
});

test('renaming generated text updates the diff baseline without creating stale or manual edits', async ({ page }) => {
  await cleanSource(page, '話者1：\nえっと、結果は面白いと思います。\n\n話者10：\n確認します。');
  await rename(page, { 話者1: '田中', 話者10: '佐藤' });
  await expect(page.locator('.edited-label')).toHaveCount(0);
  await expect(page.locator('.stale-note')).toHaveCount(0);
  await page.getByRole('button', { name: '± 変更箇所', exact: true }).click();
  await expect(page.locator('.diff-content')).toContainText('田中');
  await expect(page.locator('.diff-content')).toContainText('佐藤');
  await expect(page.locator('.diff-content')).not.toContainText('話者1');
  expect((await page.locator('.diff-content del').allTextContents()).join('')).toContain('えっと、');
  await page.getByRole('button', { name: '± 編集に戻る', exact: true }).click();
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '整形結果を更新しますか？' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '文章を整える', exact: true })).toBeEnabled();
  await expect(page.getByRole('textbox', { name: resultName })).toHaveValue(/田中/);
});

test('pre-existing manual edits and changed-source warnings survive renaming and keep overwrite protection', async ({ page }) => {
  await cleanSource(page);
  await page.getByRole('textbox', { name: sourceName }).fill(`${sourceText}\n\n原文だけに追加した内容です。`);
  const result = page.getByRole('textbox', { name: resultName });
  await result.fill(`${await result.inputValue()}\n\n手動の修正を残してください。`);
  await rename(page, { 話者1: '田中' });
  await expect(page.locator('.edited-label')).toBeVisible();
  await expect(page.locator('.stale-note')).toBeVisible();
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: '整形結果を更新しますか？' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(result).toHaveValue(/手動の修正を残してください。/);
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(/原文だけに追加した内容です。/);
});

test('two speaker labels can be swapped atomically and undone before cleaning', async ({ page }) => {
  await enterSource(page);
  await rename(page, { 話者1: '話者10', 話者10: '話者1' });
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue('話者10：\n話者1と話者10の意見を比べました。\n\n話者1：\n確認を続けます。');
  await expect(page.getByRole('textbox', { name: resultName })).toHaveCount(0);
  await page.getByRole('button', { name: '置換を元に戻す', exact: true }).click();
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(sourceText);
});

test('empty and invalid names cannot be applied, and cancelling leaves the document untouched', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: '話者名を置換', exact: true });
  await expect(trigger).toBeDisabled();
  await page.getByRole('textbox', { name: sourceName }).fill(sourceText);
  const dialog = await openNames(page);
  const first = dialog.getByRole('textbox', { name: '話者1 の変更後の名前', exact: true });
  const apply = dialog.getByRole('button', { name: 'まとめて置換', exact: true });
  await expect(apply).toBeDisabled();
  await first.fill('');
  await expect(apply).toBeDisabled();
  await first.fill('田中：主任');
  await expect(apply).toBeDisabled();
  await first.fill('田中');
  await expect(apply).toBeEnabled();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(sourceText);
  await expect(page.getByRole('button', { name: '置換を元に戻す', exact: true })).toBeHidden();
  await expect(trigger).toBeFocused();
});

for (const editor of ['source', 'result'] as const) {
  test(`editing the ${editor} after a rename invalidates undo instead of discarding the new edits`, async ({ page }) => {
    await cleanSource(page);
    await rename(page, { 話者1: '田中' });
    const undo = page.getByRole('button', { name: '置換を元に戻す', exact: true });
    await expect(undo).toBeVisible();
    const field = page.getByRole('textbox', { name: editor === 'source' ? sourceName : resultName });
    const updated = `${await field.inputValue()}\n\n後から入力した文章です。`;
    await field.fill(updated);
    await expect(undo).toBeHidden();
    await expect(field).toHaveValue(updated);
  });
}

test('an in-flight AI request locks speaker replacement until it has been cancelled', async ({ page }) => {
  await enterSource(page);
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByRole('radio', { name: /AIで整文/ }).check();
  await page.getByLabel('APIトークン', { exact: true }).fill('fake-token-for-speaker-lock-test');
  await page.getByRole('button', { name: '設定を閉じる', exact: true }).click();
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await page.route('**/api/clean', async route => {
    requested = true;
    await pending;
    await route.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify({ type: 'complete', text: sourceText, chunks: 1, provider: 'openai' }) + '\n' }).catch(() => {});
  });
  try {
    await page.getByRole('button', { name: '文章を整える', exact: true }).click();
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByRole('button', { name: '話者名を置換', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: '中止', exact: true }).click();
  } finally { release(); }
  await expect(page.getByRole('button', { name: '話者名を置換', exact: true })).toBeEnabled();
  await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(sourceText);
});

for (const width of [320, 390]) {
  test(`the ${width}px speaker dialog fits, supports keyboard apply and restores focus`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await enterSource(page);
    const trigger = page.getByRole('button', { name: '話者名を置換', exact: true });
    const dialog = await openNames(page);
    const field = dialog.getByRole('textbox', { name: '話者1 の変更後の名前', exact: true });
    await expect(field).toBeFocused();
    await field.fill('インタビュアー');
    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`speaker-dialog-${width}.png`) });
    await dialog.getByRole('button', { name: 'まとめて置換', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.getByRole('textbox', { name: sourceName })).toHaveValue(/^インタビュアー：/);
    await openNames(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}
