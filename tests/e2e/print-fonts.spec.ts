import { expect, test, type Page } from '@playwright/test';

const fontChoices = [
  { id: 'mincho', family: 'Totonoe Mincho' },
  { id: 'gothic', family: 'Totonoe Gothic' },
  { id: 'maru', family: 'Totonoe Maru' },
] as const;
const question = '調査の結果を教えてください。';
const firstParagraph = '結果には違いがありました。参加した人の状況も確認し、判断が難しい表現はそのまま残しています。'.repeat(90);
const lastParagraph = 'これは手動で追記した文章です。読み返すときに意味を失わないように、最後の発言まで残します。'.repeat(60);
const transcript = `インタビュアー：\n${question}\n\n参加者：\n${firstParagraph}\n\n${lastParagraph}`;
const spokenText = question + firstParagraph + lastParagraph;

async function openPreview(page: Page, text = transcript) {
  await page.goto('/');
  await page.getByRole('textbox', { name: '文字起こしの原文' }).fill('先生：\n結果を確認します。');
  await page.getByRole('button', { name: '文章を整える', exact: true }).click();
  const result = page.getByRole('textbox', { name: '整形後の文章。直接編集できます' });
  await expect(result).toBeVisible();
  await result.fill(text);
  await page.getByRole('button', { name: '印刷プレビュー', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '印刷プレビュー' })).toBeVisible();
  return result;
}

async function expectReady(page: Page, family: string) {
  await expect(page.getByRole('button', { name: '印刷する', exact: true })).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'PDFに保存', exact: true })).toBeEnabled();
  await expect(page.locator('.print-pages')).toHaveAttribute('aria-busy', 'false');
  const loaded = await page.evaluate((name) => ({
    faces: [...document.fonts].filter(face => face.family.replaceAll('"', '') === name).map(face => ({ weight: face.weight, status: face.status })),
    regular: document.fonts.check(`400 12px "${name}"`, '日本語の文章'),
    bold: document.fonts.check(`700 12px "${name}"`, '日本語の文章'),
    family: getComputedStyle(document.querySelector('.print-pages .print-fragment p')!).fontFamily,
  }), family);
  expect(loaded.faces.length).toBeGreaterThan(0);
  expect(loaded.faces.every(face => face.status === 'loaded')).toBe(true);
  expect(loaded.regular).toBe(true);
  expect(loaded.bold).toBe(true);
  expect(loaded.family).toContain(family);
}

async function inspectPages(page: Page) {
  return page.evaluate(() => {
    const sheets = [...document.querySelectorAll('.print-pages .print-page')];
    return {
      count: sheets.length,
      text: [...document.querySelectorAll('.print-pages .print-fragment p')].map(node => node.textContent).join(''),
      overflow: sheets.flatMap((sheet, index) => {
        const body = sheet.querySelector('.print-page-content')!;
        const last = body.lastElementChild;
        const difference = last ? last.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom : 0;
        return difference > 1 ? [{ page: index + 1, difference }] : [];
      }),
    };
  });
}

async function expectAllPrintedTextUses(page: Page, family: string) {
  for (const selector of ['.print-document-heading h1', '.print-document-heading p', '.print-fragment h2', '.print-fragment p', '.print-page-number']) {
    const element = page.locator(`.print-pages ${selector}`).first();
    await expect(element).toHaveCount(1);
    expect(await element.evaluate(node => getComputedStyle(node).fontFamily)).toContain(family);
  }
}

test('all three real fonts retain every paragraph and produce matching A4 PDF pages', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await openPreview(page);
  await page.getByLabel('タイトル', { exact: true }).fill('書体を変えて読み返すインタビュー');
  await page.getByLabel('日付を表示', { exact: true }).check();
  for (const font of fontChoices) {
    await page.getByRole('combobox', { name: 'フォント', exact: true }).selectOption(font.id);
    await expectReady(page, font.family);
    await expectAllPrintedTextUses(page, font.family);
    const preview = await inspectPages(page);
    expect(preview.count).toBeGreaterThan(1);
    expect(preview.text).toBe(spokenText);
    expect(preview.overflow).toEqual([]);

    // Computed CSS alone can name an unloaded fallback. Chromium reports the font
    // actually used to draw these Japanese glyphs, so verify the embedded face too.
    const session = await page.context().newCDPSession(page);
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const document = await session.send('DOM.getDocument');
    const node = await session.send('DOM.querySelector', { nodeId: document.root.nodeId, selector: '.print-pages .print-fragment p' });
    const platform = await session.send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId });
    expect(platform.fonts.some(face => face.isCustomFont && face.glyphCount > 0)).toBe(true);
    await session.detach();

    await page.emulateMedia({ media: 'print' });
    await expectAllPrintedTextUses(page, font.family);
    const printed = await inspectPages(page);
    expect(printed.text).toBe(spokenText);
    expect(printed.overflow).toEqual([]);
    const pdfPath = testInfo.outputPath(`print-${font.id}.pdf`);
    const pdf = await page.pdf({ path: pdfPath, preferCSSPageSize: true, displayHeaderFooter: false });
    expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(preview.count);
    await testInfo.attach(`${font.id} A4 PDF`, { path: pdfPath, contentType: 'application/pdf' });
    await page.emulateMedia({ media: 'screen' });
  }
  expect(errors).toEqual([]);
});

test('printing waits for the rounded font bold face, then enables with the complete text', async ({ page }) => {
  await openPreview(page);
  await expectReady(page, 'Totonoe Mincho');
  let releaseBold: () => void = () => {};
  const boldGate = new Promise<void>(resolve => { releaseBold = resolve; });
  let requested = false;
  await page.route('**/fonts/zen-maru-gothic-bold.woff2', async route => {
    requested = true;
    await boldGate;
    await route.continue();
  });
  const regularResponse = page.waitForResponse('**/fonts/zen-maru-gothic-regular.woff2');
  await page.getByRole('combobox', { name: 'フォント', exact: true }).selectOption('maru');
  expect((await regularResponse).ok()).toBe(true);
  await expect.poll(() => requested).toBe(true);
  await expect(page.locator('.print-pages')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('button', { name: '印刷する', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'PDFに保存', exact: true })).toBeDisabled();
  releaseBold();
  await expectReady(page, 'Totonoe Maru');
  expect((await inspectPages(page)).text).toBe(spokenText);
});

test('a failed font download cannot be printed and retry preserves the edited document', async ({ page }) => {
  const result = await openPreview(page);
  await expectReady(page, 'Totonoe Mincho');
  await page.getByLabel('タイトル', { exact: true }).fill('手動でつけたタイトル');
  let shouldFail = true;
  let requests = 0;
  await page.route('**/fonts/noto-sans-jp-variable.woff2', async route => {
    requests++;
    if (shouldFail) await route.abort('failed');
    else await route.continue();
  });
  await page.getByRole('combobox', { name: 'フォント', exact: true }).selectOption('gothic');
  await expect(page.locator('.print-page-status')).toContainText('フォントを読み込めませんでした');
  await expect(page.getByRole('button', { name: '印刷する', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'PDFに保存', exact: true })).toBeDisabled();
  await expect(result).toHaveValue(transcript);
  // The browser's own Print command bypasses disabled application buttons.
  // Do not expose the previous font's pages while the selected font has failed.
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-pages')).toBeHidden();
  await expect(page.locator('.print-page-status')).toBeVisible();
  await expect(page.locator('.print-page-status')).toContainText('フォントを読み込めませんでした');
  await expect(page.getByRole('button', { name: 'もう一度読み込む', exact: true })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  shouldFail = false;
  await page.getByRole('button', { name: 'もう一度読み込む', exact: true }).click();
  await expectReady(page, 'Totonoe Gothic');
  expect(requests).toBe(2);
  expect((await inspectPages(page)).text).toBe(spokenText);
  await expect(page.locator('.print-pages .print-document-heading h1')).toHaveText('手動でつけたタイトル');
  await page.keyboard.press('Escape');
  await expect(result).toHaveValue(transcript);
});

test('late font downloads cannot mark a newer selection ready or replace its pagination', async ({ page }) => {
  await openPreview(page);
  await expectReady(page, 'Totonoe Mincho');
  let releaseMaru: () => void = () => {};
  let releaseGothic: () => void = () => {};
  const maruGate = new Promise<void>(resolve => { releaseMaru = resolve; });
  const gothicGate = new Promise<void>(resolve => { releaseGothic = resolve; });
  let maruRequests = 0;
  let gothicRequested = false;
  await page.route('**/fonts/zen-maru-gothic-*.woff2', async route => {
    maruRequests++;
    await maruGate;
    await route.continue();
  });
  await page.route('**/fonts/noto-sans-jp-variable.woff2', async route => {
    gothicRequested = true;
    await gothicGate;
    await route.continue();
  });
  const choice = page.getByRole('combobox', { name: 'フォント', exact: true });
  await choice.selectOption('maru');
  await expect.poll(() => maruRequests).toBe(2);
  await choice.selectOption('gothic');
  await expect.poll(() => gothicRequested).toBe(true);
  releaseMaru();
  await expect.poll(() => page.evaluate(() => [...document.fonts].filter(face => face.family.replaceAll('"', '') === 'Totonoe Maru' && face.status === 'loaded').length)).toBe(2);
  await expect(choice).toHaveValue('gothic');
  await expect(page.getByRole('button', { name: '印刷する', exact: true })).toBeDisabled();
  await expect(page.locator('.print-pages')).toHaveAttribute('aria-busy', 'true');
  await choice.selectOption('mincho');
  await expectReady(page, 'Totonoe Mincho');
  releaseGothic();
  await expect.poll(() => page.evaluate(() => [...document.fonts].some(face => face.family.replaceAll('"', '') === 'Totonoe Gothic' && face.status === 'loaded'))).toBe(true);
  await expect(choice).toHaveValue('mincho');
  await expectReady(page, 'Totonoe Mincho');
  const printed = await inspectPages(page);
  expect(printed.text).toBe(spokenText);
  expect(printed.overflow).toEqual([]);
});

for (const width of [320, 390]) {
  test(`the font control remains usable in the ${width}px print settings`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openPreview(page, '先生：\n手動で編集した文章です。書体を変えても内容をそのまま残します。');
    await expectReady(page, 'Totonoe Mincho');
    await page.locator('.print-settings summary').click();
    const choice = page.getByRole('combobox', { name: 'フォント', exact: true });
    await expect(choice).toBeVisible();
    await choice.selectOption('maru');
    await expectReady(page, 'Totonoe Maru');
    const bounds = await choice.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(await page.locator('.print-dialog').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await page.locator('.print-settings').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: '印刷プレビュー', exact: true })).toBeFocused();
  });
}
