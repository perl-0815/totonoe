import { expect, test } from '@playwright/test';

test('local cleanup, manual edits, diff, clipboard and A4 preview work without any AI request', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors: string[] = [];
  const aiRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().includes('/api/clean')) aiRequests.push(request.url()); });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '文章を整える', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'サンプルを入力', exact: true }).click();
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  const result = page.getByRole('textbox', { name: '整形後の文章。直接編集できます' });
  await expect(result).toBeVisible();
  await expect(result).not.toHaveValue(/えっと、/);
  await expect(result).toHaveValue(/かな/);
  await expect(result).toHaveValue(/重要ではない/);
  await result.fill(`${await result.inputValue()}\n\n手動で追記した確認事項。`);
  await page.getByRole('button', { name: 'コピー', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('手動で追記した確認事項。');
  await page.getByRole('button', { name: 'コピー形式を選択' }).click();
  await page.getByRole('button', { name: 'Markdownをコピー' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('**インタビュアー**');
  await page.getByRole('button', { name: '± 変更箇所' }).click();
  await expect(page.locator('.diff-content del')).not.toHaveCount(0);
  await expect(page.locator('.diff-content ins')).not.toHaveCount(0);
  await page.getByRole('button', { name: '± 編集に戻る' }).click();
  await page.getByRole('button', { name: '印刷プレビュー', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '印刷プレビュー' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'PDFに保存' })).toBeEnabled();
  await page.getByLabel('タイトル', { exact: true }).fill('インタビュー記録');
  await expect(page.locator('.print-pages .print-document-heading h1')).toHaveText('インタビュー記録');
  await expect(page.locator('.print-pages')).toContainText('手動で追記した確認事項。');
  let printCalls = 0;
  await page.exposeFunction('reportPrint', () => { printCalls++; });
  await page.evaluate(() => { window.print = () => { void (window as unknown as { reportPrint: () => Promise<void> }).reportPrint(); }; });
  await page.getByRole('button', { name: 'PDFに保存' }).click();
  await expect.poll(() => printCalls).toBe(1);
  await page.getByRole('button', { name: '印刷する', exact: true }).click();
  await expect.poll(() => printCalls).toBe(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(result).toHaveValue(/手動で追記/);
  expect(aiRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test('AI is opt-in, sends BYOK via same-origin, reports errors and preserves an edited result', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: '文字起こしの原文' }).fill('先生：\nえっと、結果は面白いと思います。');
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  const result = page.getByRole('textbox', { name: '整形後の文章。直接編集できます' });
  await expect(result).toBeVisible();
  await result.fill('手動編集を残します。');
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByRole('radio', { name: /AIで整文/ }).check();
  await page.getByLabel('APIトークン', { exact: true }).fill('fake-token-for-contract-testing');
  await page.getByRole('button', { name: '設定を閉じる' }).click();
  await page.route('**/api/clean', async route => {
    const input = route.request().postDataJSON();
    expect(input.credentials.apiKey).toBe('fake-token-for-contract-testing');
    expect(input.credentials.provider).toBe('openai');
    await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'APIキーが認証されませんでした。' }) });
  });
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '文章を整える', exact: true }).click();
  await expect(page.locator('.error-banner')).toContainText('APIキーが認証されませんでした');
  await expect(result).toHaveValue('手動編集を残します。');
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload();
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await expect(page.getByRole('radio', { name: /ローカル処理/ })).toBeChecked();
  await page.getByRole('radio', { name: /AIで整文/ }).check();
  await expect(page.getByLabel('APIトークン', { exact: true })).toHaveValue('');
});

test('mobile tabs, settings, dark mode and narrow layout remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'サンプルを入力', exact: true }).click();
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  await expect(page.getByRole('tab', { name: '整形後' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('textbox', { name: '整形後の文章。直接編集できます' })).toBeVisible();
  await page.getByRole('tab', { name: '整形後' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: /原文/ })).toBeFocused();
  await expect(page.getByRole('textbox', { name: '文字起こしの原文' })).toBeVisible();
  await page.getByRole('button', { name: '詳細設定' }).click();
  await page.getByRole('checkbox', { name: /原文を最大限維持する/ }).check();
  await expect(page.getByRole('checkbox', { name: '口語を少しだけ文章語にする' })).toBeDisabled();
  await page.getByRole('button', { name: 'ダークテーマに切り替え' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('emptying a result keeps the editor mounted and supports rewriting', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: '文字起こしの原文' }).fill('えっと、原文を残します。');
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  const result = page.getByRole('textbox', { name: '整形後の文章。直接編集できます' });
  await result.fill('');
  await expect(result).toBeVisible();
  await expect(page.getByRole('button', { name: '± 変更箇所' })).toBeEnabled();
  await result.fill('書き直した文章です。');
  await expect(result).toHaveValue('書き直した文章です。');
});

test('pending AI keeps privacy truthful, can be cancelled, and never overwrites prior content', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: '文字起こしの原文' }).fill('先生：結果を確認します。');
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByRole('radio', { name: /AIで整文/ }).check();
  await page.getByLabel('APIトークン', { exact: true }).fill('fake-token-for-contract-testing');
  await page.getByRole('button', { name: '設定を閉じる' }).click();
  let release: () => void = () => {};
  await page.route('**/api/clean', async route => {
    await new Promise<void>(resolve => { release = resolve; });
    await route.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify({ type: 'complete', text: '遅れて返る応答', chunks: 1, provider: 'openai' }) + '\n' }).catch(() => {});
  });
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  await expect(page.getByRole('button', { name: 'データの扱い' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '設定', exact: true })).toBeDisabled();
  await expect(page.locator('.privacy-line')).toContainText('入力文を選択したAIサービスに送信します');
  await page.getByRole('button', { name: '中止', exact: true }).click();
  release();
  await expect(page.getByRole('button', { name: '文章を整える', exact: true })).toBeEnabled();
  await expect(page.getByRole('textbox', { name: '文字起こしの原文' })).toHaveValue('先生：結果を確認します。');
  await expect(page.getByRole('textbox', { name: '整形後の文章。直接編集できます' })).toHaveCount(0);
});

test('mobile mode picker shows desktop icons, selects every mode and restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: /^整え方：/ });
  const dialog = page.getByRole('dialog', { name: '整え方を選択' });
  const labels = ['ケバ取り', '読みやすく整文', 'インタビュー', 'フィードバック', '議事録'];
  for (const label of labels) {
    await trigger.click();
    await expect(dialog).toBeVisible();
    for (const item of labels) {
      const option = dialog.getByRole('button', { name: item, exact: true });
      const desktop = page.locator('.mode-tab').filter({ hasText: item });
      const desktopIcon = await desktop.locator('svg').getAttribute('class');
      await expect(option.locator('svg').first()).toHaveAttribute('class', desktopIcon!);
    }
    await dialog.getByRole('button', { name: label, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveAccessibleName(`整え方：${label}`);
    await expect(trigger).toBeFocused();
    await expect(page.locator('.mode-tab').filter({ hasText: label })).toHaveAttribute('aria-pressed', 'true');
  }
  await trigger.click();
  await expect(dialog.getByRole('button', { name: '議事録', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: '詳細設定' }).click();
  await page.getByRole('checkbox', { name: 'フィラーを取り除く' }).uncheck();
  await trigger.click();
  await dialog.getByRole('button', { name: '議事録', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'フィラーを取り除く' })).not.toBeChecked();
  await page.getByRole('button', { name: '詳細設定' }).click();
  await page.getByRole('button', { name: 'ダークテーマに切り替え' }).click();
  await page.setViewportSize({ width: 320, height: 568 });
  await trigger.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'インタビュー', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAccessibleName('整え方：インタビュー');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(trigger).toBeHidden();
  await expect(page.getByRole('button', { name: 'インタビュー', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('extended fillers are removed locally while quoted expressions and meanings stay intact', async ({ page }) => {
  await page.goto('/');
  const source = '先生：\nあー、ええと、あのー、多分この結果は大事かなと思います。\n「アー、」という声と、あーだこうだという表現は残します。';
  await page.getByRole('textbox', { name: '文字起こしの原文' }).fill(source);
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '整形後の文章。直接編集できます' })).toHaveValue('先生：\n多分この結果は大事かなと思います。\n「アー、」という声と、あーだこうだという表現は残します。');
});
