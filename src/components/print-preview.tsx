'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, FileDown, Printer, Settings2, X } from 'lucide-react';
import type { PrintFont, PrintSettings } from '@/lib/types';
import { preferredSplit, transcriptFragments, type PrintFragment } from '@/lib/print';
import { loadPrintFont, PRINT_FONTS } from '@/lib/print-fonts';
import './print-preview.css';

type PrintPage = { fragments: PrintFragment[] };
const PAPER_WIDTH = 210 * 96 / 25.4;
const PAPER_HEIGHT = 297 * 96 / 25.4;

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function DocumentHeading({ settings }: { settings: PrintSettings }) {
  if (!settings.title && (!settings.showDate || !settings.date)) return null;
  return <header className="print-document-heading">
    {settings.title && <h1>{settings.title}</h1>}
    {settings.showDate && settings.date && <p>{settings.date.replace(/-/g, '.')}</p>}
  </header>;
}

function Fragment({ fragment, first }: { fragment: PrintFragment; first: boolean }) {
  return <section className="print-fragment" data-first={first} data-block={fragment.startsBlock}>
    {fragment.speaker && <h2>{fragment.speaker}</h2>}
    {fragment.text && <p>{fragment.text}</p>}
  </section>;
}

export function PrintPreview({ text, onClose }: { text: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const measureBodyRef = useRef<HTMLDivElement>(null);
  const measureHeadingRef = useRef<HTMLDivElement>(null);
  const measureFragmentRef = useRef<HTMLElement>(null);
  const [settings, setSettings] = useState<PrintSettings>(() => ({
    title: '文字起こし', date: localDate(), showDate: false, margin: 20, fontSize: 11,
    fontFamily: 'mincho',
    lineHeight: 1.8, pageNumbers: true, showSpeakers: true, speakerSpacing: 6,
  }));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scale, setScale] = useState(0.8);
  const [pagination, setPagination] = useState<{ key: string; pages: PrintPage[] }>();
  const [layoutError, setLayoutError] = useState('');
  const [fontRetry, setFontRetry] = useState(0);
  const font = PRINT_FONTS.find(item => item.id === settings.fontFamily)!;
  const fragments = useMemo(() => transcriptFragments(text, settings.showSpeakers), [text, settings.showSpeakers]);
  const layoutKey = JSON.stringify([text, settings, fontRetry]);
  const ready = pagination?.key === layoutKey && !layoutError;
  const pages = pagination?.pages ?? [];
  const pageStyle = {
    '--print-font-family': `"${font.family}", ${font.fallback}`,
    '--print-margin': `${settings.margin}mm`, '--print-font-size': `${settings.fontSize}pt`,
    '--print-line-height': settings.lineHeight, '--print-speaker-gap': `${settings.speakerSpacing}mm`,
    '--print-footer-space': settings.pageNumbers ? '8mm' : '0mm',
    '--print-scale': scale, '--print-sheet-width': `${PAPER_WIDTH * scale}px`,
    '--print-sheet-height': `${PAPER_HEIGHT * scale}px`,
  } as CSSProperties;

  function update<K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) {
    setLayoutError('');
    setSettings((previous) => ({ ...previous, [key]: value }));
  }

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.showModal();
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog?.close();
      document.body.style.overflow = bodyOverflow;
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const observer = new ResizeObserver(([entry]) => {
      const padding = entry.contentRect.width < 600 ? 24 : 64;
      setScale(Math.min(1, Math.max(0.2, (entry.contentRect.width - padding) / PAPER_WIDTH)));
    });
    observer.observe(scroll);
    const frame = requestAnimationFrame(() => setSettingsOpen(window.innerWidth >= 800));
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    void loadPrintFont(font).then(() => {
      if (cancelled) return;
      frame = requestAnimationFrame(() => {
        if (cancelled) return;
        const body = measureBodyRef.current;
        const heading = measureHeadingRef.current;
        const sample = measureFragmentRef.current;
        if (!body || !heading || !sample) return;
        const speakerElement = sample.querySelector('h2')!;
        const paragraphElement = sample.querySelector('p')!;
        const capacity = body.getBoundingClientRect().height - 1;
        const headingHeight = heading.getBoundingClientRect().height;
        const measure = (fragment: PrintFragment, first: boolean) => {
          sample.dataset.first = String(first);
          sample.dataset.block = String(fragment.startsBlock);
          speakerElement.textContent = fragment.speaker ?? '';
          speakerElement.hidden = !fragment.speaker;
          paragraphElement.textContent = fragment.text;
          paragraphElement.hidden = !fragment.text;
          return sample.getBoundingClientRect().height;
        };

        try {
          const result: PrintPage[] = [{ fragments: [] }];
          let used = headingHeight;
          let partNumber = 0;
          const currentPage = () => result[result.length - 1];
          const nextPage = () => { result.push({ fragments: [] }); used = 0; };
          const append = (fragment: PrintFragment) => {
            used += measure(fragment, currentPage().fragments.length === 0);
            currentPage().fragments.push({ ...fragment, id: `${fragment.id}-${partNumber++}` });
          };

          for (const original of fragments) {
            let remaining = { ...original };
            while (true) {
              const first = currentPage().fragments.length === 0;
              const characters = Array.from(remaining.text);
              // Limit each probe before measuring: laying out the entire remainder on
              // every page makes a single 100,000-character paragraph needlessly slow.
              let upperBound = Math.min(characters.length, 4096);
              let probe = { ...remaining, text: characters.slice(0, upperBound).join('') };
              let emptyPageHeight = measure(probe, true);
              while (upperBound < characters.length && emptyPageHeight <= capacity) {
                upperBound = Math.min(characters.length, upperBound * 2);
                probe = { ...remaining, text: characters.slice(0, upperBound).join('') };
                emptyPageHeight = measure(probe, true);
              }
              const measuredWhole = upperBound === characters.length;
              const fullHeight = measure(probe, first);
              if (measuredWhole && used + fullHeight <= capacity) { append(remaining); break; }
              const fitsWholePage = measuredWhole && emptyPageHeight <= capacity;
              if (fitsWholePage && used > 0) { nextPage(); continue; }

              let low = 0;
              let high = upperBound;
              while (low < high) {
                const middle = Math.ceil((low + high) / 2);
                const candidate = { ...remaining, text: characters.slice(0, middle).join('') };
                if (used + measure(candidate, first) <= capacity) low = middle;
                else high = middle - 1;
              }
              // Keep the speaker and at least a short passage together.
              if ((low === 0 || low < Math.min(24, characters.length)) && used > 0) { nextPage(); continue; }
              if (low === 0) throw new Error('文章を用紙に配置できませんでした。文字サイズか余白を小さくしてください。');
              const split = preferredSplit(remaining.text, low);
              append({ ...remaining, text: characters.slice(0, split).join('') });
              const tail = characters.slice(split).join('');
              if (!tail) break;
              remaining = { ...remaining, speaker: undefined, startsBlock: false, text: tail };
              nextPage();
            }
          }
          setLayoutError('');
          setPagination({ key: layoutKey, pages: result });
        } catch (error) {
          setLayoutError(error instanceof Error ? error.message : '印刷レイアウトを作成できませんでした。');
        }
      });
    }).catch(() => {
      if (!cancelled) setLayoutError('フォントを読み込めませんでした。別の書体を選ぶか、もう一度お試しください。');
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [fragments, layoutKey, font, fontRetry]);

  async function print() {
    if (!ready) return;
    await document.fonts.ready;
    window.print();
  }

  return createPortal(<dialog ref={dialogRef} className="print-dialog" aria-labelledby="print-preview-title" style={pageStyle}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="print-dialog-bar">
      <div className="print-dialog-title"><h2 id="print-preview-title">印刷プレビュー</h2><span>A4</span></div>
      <div className="print-dialog-actions">
        <button type="button" className="print-action-button print-action-button-secondary" disabled={!ready} onClick={print}><FileDown size={16} aria-hidden="true" />PDFに保存</button>
        <button type="button" className="print-action-button print-action-button-primary" disabled={!ready} onClick={print}><Printer size={16} aria-hidden="true" />印刷する</button>
        <button type="button" className="print-close" aria-label="印刷プレビューを閉じる" onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </div>
    </header>
    <div className="print-preview-layout">
      <aside className="print-settings">
        <details open={settingsOpen} onToggle={(event) => setSettingsOpen(event.currentTarget.open)}>
          <summary><Settings2 size={16} aria-hidden="true" />印刷設定<ChevronDown size={16} aria-hidden="true" /></summary>
          <div className="print-settings-fields">
            <label className="print-field"><span>タイトル</span><input value={settings.title} maxLength={120} onChange={(event) => update('title', event.target.value)} placeholder="タイトルなし" /></label>
            <label className="print-check"><input type="checkbox" checked={settings.showDate} onChange={(event) => update('showDate', event.target.checked)} /><span>日付を表示</span></label>
            {settings.showDate && <label className="print-field"><span className="print-visually-hidden">印刷する日付</span><input type="date" value={settings.date} onChange={(event) => update('date', event.target.value)} /></label>}
            <div className="print-settings-divider" />
            <label className="print-field"><span>余白</span><select aria-label="余白" value={settings.margin} onChange={(event) => update('margin', Number(event.target.value))}><option value={15}>狭め · 15 mm</option><option value={20}>標準 · 20 mm</option><option value={25}>広め · 25 mm</option></select></label>
            <label className="print-field"><span>フォント</span><select aria-label="フォント" value={settings.fontFamily} onChange={(event) => update('fontFamily', event.target.value as PrintFont)}>{PRINT_FONTS.map(item => <option key={item.id} value={item.id}>{item.label}{item.id === 'mincho' ? ' · 標準' : ''}</option>)}</select></label>
            <label className="print-field"><span>文字サイズ</span><select aria-label="文字サイズ" value={settings.fontSize} onChange={(event) => update('fontSize', Number(event.target.value))}>{[10, 11, 12, 13, 14].map((size) => <option key={size} value={size}>{size} pt{size === 11 ? ' · 標準' : ''}</option>)}</select></label>
            <label className="print-field"><span>行間</span><select aria-label="行間" value={settings.lineHeight} onChange={(event) => update('lineHeight', Number(event.target.value))}><option value={1.5}>1.5 · コンパクト</option><option value={1.8}>1.8 · 標準</option><option value={2.1}>2.1 · ゆったり</option></select></label>
            <label className="print-check"><input type="checkbox" checked={settings.pageNumbers} onChange={(event) => update('pageNumbers', event.target.checked)} /><span>ページ番号を表示</span></label>
            <div className="print-settings-divider" />
            <label className="print-check"><input type="checkbox" checked={settings.showSpeakers} onChange={(event) => update('showSpeakers', event.target.checked)} /><span>話者名を表示</span></label>
            <label className="print-field"><span>発言ごとの余白</span><select aria-label="発言ごとの余白" value={settings.speakerSpacing} onChange={(event) => update('speakerSpacing', Number(event.target.value))}><option value={3}>狭め · 3 mm</option><option value={6}>標準 · 6 mm</option><option value={9}>広め · 9 mm</option></select></label>
          </div>
        </details>
        <p className="print-save-note">PDFは、印刷画面の保存先で「PDFに保存」を選んでください。</p>
        <p className="print-save-note">用紙はA4、倍率は100%。ブラウザのヘッダーとフッターはオフにしてください。</p>
      </aside>
      <div className="print-pages-scroll" ref={scrollRef}>
        <div className="print-page-status" role="status" aria-live="polite">{layoutError || (ready ? `${pages.length}ページ · A4 / 210 × 297 mm` : 'フォントを読み込み、用紙に合わせて配置しています…')}{layoutError && <button type="button" className="print-layout-retry" onClick={() => { setLayoutError(''); setFontRetry(value => value + 1); }}>もう一度読み込む</button>}</div>
        <div className="print-pages" aria-busy={!ready}>
          {pages.map((page, index) => <div key={index} className="print-sheet-wrap">
            <article className="print-page" aria-label={`${index + 1}ページ`}>
              <div className="print-page-content">
                {index === 0 && <DocumentHeading settings={settings} />}
                {page.fragments.map((fragment, fragmentIndex) => <Fragment key={fragment.id} fragment={fragment} first={fragmentIndex === 0} />)}
              </div>
              {settings.pageNumbers && <footer className="print-page-number">{index + 1} / {pages.length}</footer>}
            </article>
          </div>)}
        </div>
      </div>
    </div>
    <div className="print-page print-measure" aria-hidden="true">
      <div className="print-page-content" ref={measureBodyRef}>
        <div ref={measureHeadingRef}><DocumentHeading settings={settings} /></div>
        <section className="print-fragment" ref={measureFragmentRef}><h2 /><p /></section>
      </div>
    </div>
  </dialog>, document.body);
}
