'use client';

import { useEffect, useRef, useState } from 'react';
import { AlignLeft, ArrowDownToLine, ArrowRight, Check, ChevronDown, ChevronRight, Clipboard, Copy, FileText, HelpCircle, LoaderCircle, LockKeyhole, Moon, PenLine, Printer, Replace, RotateCcw, Settings2, ShieldCheck, SlidersHorizontal, Sun, X } from 'lucide-react';
import type { AICredentials, CleanEvent, CleaningMode } from '@/lib/types';
import { MAX_CHARACTERS, MODES, OPTION_LABELS, SAMPLE_TEXT, optionsForMode } from '@/lib/editor';
import { cleanLocally } from '@/lib/local-cleaner';
import { transcriptToMarkdown } from '@/lib/print';
import { Modal } from './modal';
import { MobileModePicker, MODE_ICONS } from './mode-picker';
import { DiffView } from './diff-view';
import { PrintPreview } from './print-preview';
import { SpeakerReplace } from './speaker-replace';
import { replaceSpeakers } from '@/lib/speakers';

const formatNumber = (n: number) => n.toLocaleString('ja-JP');
type ConfirmAction = 'sample' | 'clear' | 'replace';
type SpeakerUndo = { source: string; result: string; sourceSnapshot: string; generatedResult: string };

export function TranscriptEditor() {
  const [source, setSource] = useState('');
  const [result, setResult] = useState('');
  const [hasResult, setHasResult] = useState(false);
  const [sourceSnapshot, setSourceSnapshot] = useState('');
  const [generatedResult, setGeneratedResult] = useState('');
  const [resultEngine, setResultEngine] = useState<'local' | 'ai'>('local');
  const [mode, setMode] = useState<CleaningMode>('readable');
  const [options, setOptions] = useState(optionsForMode('readable'));
  const [advanced, setAdvanced] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [tab, setTab] = useState<'source' | 'result'>('source');
  const [dark, setDark] = useState(false);
  const [settings, setSettings] = useState(false);
  const [preview, setPreview] = useState(false);
  const [speakerReplace, setSpeakerReplace] = useState(false);
  const [speakerUndo, setSpeakerUndo] = useState<SpeakerUndo | null>(null);
  const [engine, setEngine] = useState<'local' | 'ai'>('local');
  const [credentials, setCredentials] = useState<AICredentials>({ provider: 'openai', apiKey: '' });
  const [busy, setBusy] = useState(false);
  const [processingEngine, setProcessingEngine] = useState<'local' | 'ai'>('local');
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [copyMenu, setCopyMenu] = useState(false);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLTextAreaElement>(null);
  const speakerReplaceRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasContent = source.length > 0 || result.length > 0;
  const selectedMode = MODES.find(item => item.id === mode)!;
  const dirty = result !== generatedResult;
  const stale = hasResult && source !== sourceSnapshot;
  const displayedEngine = busy ? processingEngine : engine;
  const tooLong = source.length > MAX_CHARACTERS;

  useEffect(() => {
    if (!hasContent) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasContent]);
  useEffect(() => () => { abortRef.current?.abort(); if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

  function announce(message: string) {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 4500);
  }
  function changeMode(value: CleaningMode) { setMode(value); setOptions(optionsForMode(value)); }
  function toggleTheme() { setDark(!dark); document.documentElement.dataset.theme = dark ? 'light' : 'dark'; }
  function applySample() { setSource(SAMPLE_TEXT); setSpeakerUndo(null); setTab('source'); setError(''); setConfirm(null); sourceRef.current?.focus(); }
  function clearSource() { setSource(''); setSpeakerUndo(null); setError(''); setConfirm(null); sourceRef.current?.focus(); }
  function complete(text: string, input: string, usedEngine: 'local' | 'ai') {
    setHasResult(true); setResult(text); setGeneratedResult(text); setSourceSnapshot(input); setResultEngine(usedEngine);
    setSpeakerUndo(null);
    setShowDiff(false); setTab('result'); announce('文章を整えました。結果はそのまま編集できます。');
  }
  async function clean() {
    if (runningRef.current || !source.trim() || tooLong) return;
    if (engine === 'ai' && !credentials.apiKey.trim()) { setSettings(true); setError('AIを使うには、設定でAPIトークンを入力してください。'); return; }
    setConfirm(null); setError(''); setProcessingEngine(engine); setBusy(true); runningRef.current = true;
    setProgress({ completed: 0, total: 0 });
    const input = source;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (engine === 'local') {
        // Yield one frame so the processing state is visible before the synchronous local edit.
        await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
        if (controller.signal.aborted) return;
        complete(cleanLocally(input, mode, options), input, 'local');
      } else {
        const response = await fetch('/api/clean', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: input, mode, options, credentials: { ...credentials, apiKey: credentials.apiKey.trim() } }), signal: controller.signal });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || data.message || '整文できませんでした。接続とトークンを確認してください。');
        }
        if (!response.body) throw new Error('応答を受け取れませんでした。もう一度お試しください。');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pending = ''; let completedText: string | null = null;
        function readEvent(line: string) {
          if (!line.trim()) return;
          const event = JSON.parse(line) as CleanEvent;
          if (event.type === 'progress') setProgress({ completed: event.completed, total: event.total });
          else if (event.type === 'error') throw new Error(event.message);
          else if (event.type === 'complete') completedText = event.text;
        }
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            pending += decoder.decode(value, { stream: true });
            const lines = pending.split('\n'); pending = lines.pop() || '';
            lines.forEach(readEvent);
          }
          pending += decoder.decode(); readEvent(pending);
        } catch (streamError) { await reader.cancel().catch(() => {}); throw streamError; }
        if (completedText === null) throw new Error('処理が途中で終了しました。原文と以前の結果は残っています。もう一度お試しください。');
        if (!controller.signal.aborted) complete(completedText, input, 'ai');
      }
    } catch (err) {
      if (controller.signal.aborted) announce('処理を中止しました。原文と以前の結果は残っています。');
      else setError(err instanceof Error ? err.message : '処理に失敗しました。もう一度お試しください。');
    } finally { setBusy(false); runningRef.current = false; abortRef.current = null; }
  }
  function requestClean() { if (dirty && result.trim()) setConfirm('replace'); else void clean(); }
  async function copy(markdown = false) {
    setCopyMenu(false);
    try { await navigator.clipboard.writeText(markdown ? transcriptToMarkdown(result) : result); announce(markdown ? 'Markdownをコピーしました。' : 'テキストをコピーしました。'); }
    catch { setShowDiff(false); setTab('result'); resultRef.current?.focus(); resultRef.current?.select(); setError('クリップボードにアクセスできません。結果を選択し、コピーしてください。'); }
  }

  function applySpeakerNames(replacements: ReadonlyMap<string, string>): string | null {
    if (runningRef.current) return '文章を整えたあとに、もう一度お試しください。';
    try {
      const nextSource = replaceSpeakers(source, replacements);
      const nextResult = replaceSpeakers(result, replacements);
      if (nextSource.text.length > MAX_CHARACTERS || nextResult.text.length > MAX_CHARACTERS) return '置換後の文章が10万文字を超えます。名前を短くするか、文章を分けてください。';
      const nextSnapshot = replaceSpeakers(sourceSnapshot, replacements);
      const nextGenerated = replaceSpeakers(generatedResult, replacements);
      if (!nextSource.count && !nextResult.count) return '変更する話者名がありません。';
      setSpeakerUndo({ source, result, sourceSnapshot, generatedResult });
      setSource(nextSource.text); setResult(nextResult.text);
      // Rename the comparison baselines too, preserving any prior manual edits
      // and any source edits made since the last cleaning operation.
      setSourceSnapshot(nextSnapshot.text); setGeneratedResult(nextGenerated.text);
      setSpeakerReplace(false); setError('');
      announce(`話者名を${formatNumber(nextSource.count + nextResult.count)}箇所置き換えました。`);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : '話者名を置き換えられませんでした。';
    }
  }
  function undoSpeakerNames() {
    if (!speakerUndo || runningRef.current) return;
    setSource(speakerUndo.source); setResult(speakerUndo.result);
    setSourceSnapshot(speakerUndo.sourceSnapshot); setGeneratedResult(speakerUndo.generatedResult);
    setSpeakerUndo(null); announce('話者名の置換を元に戻しました。');
    speakerReplaceRef.current?.focus();
  }

  return <>
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="#main" aria-label="ととのえ メイン画面へ"><svg width="34" height="34" viewBox="0 0 64 64" aria-hidden="true"><path d="M13 7h27l11 11v39H13z" fill="currentColor" /><path d="M40 7v12h11" fill="none" stroke="var(--bg)" strokeWidth="3"/><path d="M23 29h18M23 38h18M23 47h12" stroke="var(--bg)" strokeWidth="3" strokeLinecap="round"/></svg><span>ととのえ</span><span className="brand-caption">TRANSCRIPT EDITOR</span></a>
        <div className="header-actions"><button className="text-button settings-button" onClick={() => setSettings(true)} disabled={busy}><Settings2 size={17} /><span>設定</span></button><span className="header-divider"/><button className="icon-button" aria-label={dark ? 'ライトテーマに切り替え' : 'ダークテーマに切り替え'} title={dark ? 'ライトテーマ' : 'ダークテーマ'} onClick={toggleTheme}>{dark ? <Sun size={19} /> : <Moon size={18} />}</button></div>
      </header>

      <main id="main">
        <div className="intro"><div><p className="eyebrow"><span/>ことばを、そのままに。</p><h1><span>文字起こしを、</span><span>読みやすい文章に。</span></h1></div><ol className="steps" aria-label="操作の流れ"><li className={!hasResult ? 'current' : ''}><span>01</span>貼り付ける</li><ChevronRight size={13} aria-hidden="true"/><li className={hasResult && !preview ? 'current' : ''}><span>02</span>整える</li><ChevronRight size={13} aria-hidden="true"/><li><span>03</span>印刷する</li></ol></div>

        <section className="mode-section" aria-label="整形モード">
          <div className="mode-label">整え方</div><MobileModePicker value={mode} disabled={busy} onChange={changeMode} />
          <div className="mode-tabs" role="group" aria-label="整形モードを選択">{MODES.map(item => { const Icon = MODE_ICONS[item.id]; return <button key={item.id} className={`mode-tab ${mode === item.id ? 'active' : ''}`} aria-pressed={mode === item.id} disabled={busy} onClick={() => changeMode(item.id)}><Icon size={16} aria-hidden="true" /><span>{item.label}</span></button>; })}</div>
          <button className={`text-button advanced-toggle ${advanced ? 'active' : ''}`} aria-expanded={advanced} aria-controls="advanced-settings" onClick={() => setAdvanced(!advanced)}><SlidersHorizontal size={15}/><span>詳細設定</span><ChevronDown size={14} className={advanced ? 'rotate' : ''}/></button>
        </section>
        <div className="mode-note"><span>{selectedMode.description}</span><span className="engine-badge"><span className={displayedEngine === 'local' ? 'local-dot' : 'ai-dot'}/>{displayedEngine === 'local' ? 'ローカル処理' : 'AI整文'}</span></div>
        {advanced && <div className="advanced-panel" id="advanced-settings"><div className="advanced-grid">{OPTION_LABELS.map(option => <label className={`check-option ${option.id === 'preserveOriginal' ? 'preserve-option' : ''}`} key={option.id}><input type="checkbox" checked={options[option.id]} disabled={busy || (options.preserveOriginal && ['writtenStyle', 'splitParagraphs'].includes(option.id))} onChange={event => setOptions({ ...options, [option.id]: event.target.checked })}/><span>{option.label}{option.note && <small>{option.note}</small>}</span></label>)}</div></div>}

        <div className="mobile-tabs" role="tablist" aria-label="エディタを切り替える" onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 'source' : event.key === 'End' ? 'result' : tab === 'source' ? 'result' : 'source';
          setTab(next); document.getElementById(`${next}-tab`)?.focus();
        }}><button id="source-tab" role="tab" tabIndex={tab === 'source' ? 0 : -1} aria-selected={tab === 'source'} aria-controls="source-panel" onClick={() => setTab('source')} className={tab === 'source' ? 'active' : ''}>原文 <span>{formatNumber(source.length)}</span></button><button id="result-tab" role="tab" tabIndex={tab === 'result' ? 0 : -1} aria-selected={tab === 'result'} aria-controls="result-panel" onClick={() => setTab('result')} className={tab === 'result' ? 'active' : ''}>整形後{hasResult && <span className="result-dot"/>}</button></div>

        <div className="workspace-tools">
          {speakerUndo && <button className="text-button speaker-undo" disabled={busy} onClick={undoSpeakerNames}><RotateCcw size={14} aria-hidden="true"/>置換を元に戻す</button>}
          <button ref={speakerReplaceRef} className="text-button" disabled={busy || !hasContent} onClick={() => setSpeakerReplace(true)}><Replace size={15} aria-hidden="true"/>話者名を置換</button>
        </div>
        <section className="workspace" aria-label="原文と整形結果">
          <div id="source-panel" role="tabpanel" aria-labelledby="source-tab" className={`editor-panel source-panel ${tab !== 'source' ? 'mobile-hidden' : ''}`}>
            <div className="panel-heading"><h2><span className="panel-number">01</span>原文</h2><div className="panel-heading-actions"><button className="text-button sample-button" disabled={busy} onClick={() => source.trim() && source !== SAMPLE_TEXT ? setConfirm('sample') : applySample()}><FileText size={14}/><span>サンプルを入力</span></button>{source && <button className="icon-button small" aria-label="原文をクリア" disabled={busy} onClick={() => setConfirm('clear')}><X size={15}/></button>}</div></div>
            <div className="editor-body"><textarea id="source-text" ref={sourceRef} aria-label="文字起こしの原文" placeholder={'文字起こしをここに貼り付けてください\n\nインタビューや会議、講評などの記録に。'} value={source} readOnly={busy} spellCheck={false} aria-invalid={tooLong} aria-describedby={tooLong ? 'input-limit-error' : undefined} onChange={event => { setSource(event.target.value); setSpeakerUndo(null); setError(''); }} onKeyDown={event => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); requestClean(); } }}/>{!source && <div className="input-hint" aria-hidden="true"><Clipboard size={14}/><span>そのまま貼り付けて、はじめましょう。</span></div>}</div>
            <div className="panel-footer"><span className={tooLong ? 'limit-error' : ''}>{formatNumber(source.length)}<span className="counter-unit">文字</span></span><span>最大 {formatNumber(MAX_CHARACTERS)} 文字</span></div>
          </div>

          <div id="result-panel" role="tabpanel" aria-labelledby="result-tab" className={`editor-panel result-panel ${tab !== 'result' ? 'mobile-hidden' : ''}`} aria-busy={busy}>
            <div className="panel-heading"><h2><span className="panel-number">02</span>整形後{hasResult && <span className="editable-tag"><PenLine size={11}/>編集できます</span>}</h2><button className={`text-button diff-toggle ${showDiff ? 'active' : ''}`} disabled={!hasResult || busy} aria-pressed={showDiff} onClick={() => setShowDiff(!showDiff)}><span className="diff-symbol">±</span><span>{showDiff ? '編集に戻る' : '変更箇所'}</span></button></div>
            <div className={`editor-body result-body ${busy ? 'is-processing' : ''}`}>
              {hasResult ? showDiff ? <DiffView original={sourceSnapshot} result={result}/> : <textarea id="result-text" ref={resultRef} aria-label="整形後の文章。直接編集できます" value={result} readOnly={busy} spellCheck={false} onChange={event => { setResult(event.target.value); setSpeakerUndo(null); }} /> : <div className="empty-result"><div className="empty-paper" aria-hidden="true"><span className="paper-tiny-mark"/><i/><i/><i/><i/><i/></div><h3>整えた文章が、ここに。</h3><p>言葉の意味を残して、すっきりと。<br/>整えたあとも、自由に編集できます。</p><span className="empty-paper-label">READY FOR YOUR WORDS</span></div>}
              {busy && <div className="processing-overlay"><LoaderCircle size={26} className="spin"/><strong>文章を整えています</strong><span>{processingEngine === 'ai' && progress.total ? `${progress.completed} / ${progress.total} パート完了` : processingEngine === 'local' ? 'このブラウザ内で処理しています' : '長文は区切って、順番に整えます'}</span></div>}
            </div>
            <div className="panel-footer"><span>{formatNumber(result.length)}<span className="counter-unit">文字</span>{dirty && <span className="edited-label">・手動編集済み</span>}</span>{showDiff ? <span className="diff-legend"><del>削除</del><ins>追加</ins></span> : hasResult ? <span className="completed-label"><Check size={13}/>{resultEngine === 'local' ? 'ローカルで整形' : 'AIで整形'}</span> : <span>整形後に直接編集できます</span>}</div>
          </div>
        </section>

        {tooLong && <p role="alert" id="input-limit-error" className="inline-error">一度に整えられるのは10万文字までです。文章を分けて貼り付けてください。</p>}
        {error && <div role="alert" className="error-banner"><HelpCircle size={17}/><p>{error}</p><button className="icon-button small" aria-label="エラーを閉じる" onClick={() => setError('')}><X size={15}/></button></div>}
        {stale && <p className="stale-note">原文が変更されています。整形後は、前回処理した原文の結果です。</p>}

        <div className="action-bar"><div className="primary-actions"><button className="primary-button" disabled={!source.trim() || tooLong || busy} onClick={requestClean}>{busy ? <LoaderCircle size={17} className="spin"/> : <AlignLeft size={18}/>}<span>{busy ? '文章を整えています' : '文章を整える'}</span>{!busy && <ArrowRight size={17}/>}</button>{busy ? <button className="text-button" onClick={() => abortRef.current?.abort()}>中止</button> : <span className="keyboard-hint"><kbd>⌘</kbd><kbd>↵</kbd></span>}</div><div className="export-actions"><div className="copy-group" onKeyDown={event => { if (event.key === 'Escape') { setCopyMenu(false); event.currentTarget.querySelector<HTMLButtonElement>('.copy-options')?.focus(); } }}><button className="secondary-button copy-button" disabled={!result.trim() || busy} onClick={() => void copy()}><Copy size={15}/><span>コピー</span></button><button className="secondary-button copy-options" aria-label="コピー形式を選択" disabled={!result.trim() || busy} aria-expanded={copyMenu} onClick={() => setCopyMenu(!copyMenu)}><ChevronDown size={13}/></button>{copyMenu && <><button className="menu-backdrop" aria-label="コピー形式を閉じる" onClick={() => setCopyMenu(false)}/><div className="copy-menu"><button onClick={() => void copy(false)}><FileText size={14}/>テキストをコピー</button><button onClick={() => void copy(true)}><Copy size={14}/>Markdownをコピー</button></div></>}</div><button className="secondary-button print-button" disabled={!result.trim() || busy} onClick={() => setPreview(true)}><Printer size={16}/><span>印刷プレビュー</span><ArrowDownToLine size={14}/></button></div></div>

        <div className="privacy-line"><ShieldCheck size={14}/><p>{displayedEngine === 'local' ? '文章はブラウザ内で処理され、外部に送信されません。' : 'AI整文では、入力文を選択したAIサービスに送信します。'}</p><button disabled={busy} onClick={() => setSettings(true)}>データの扱い</button></div>
        <div className="workspace-footnote"><span>ととのえ <span className="footnote-separator">/</span> ことばから、読み返せる一枚へ。</span><span>文章は自動保存されません</span></div>
      </main>
    </div>

    {settings && <Modal title="設定" onClose={() => setSettings(false)} className="settings-modal"><div className="settings-body"><fieldset className="engine-choice"><legend>文章の整え方</legend><label className={engine === 'local' ? 'chosen' : ''}><input type="radio" name="engine" value="local" checked={engine === 'local'} onChange={() => setEngine('local')}/><span><strong><ShieldCheck size={16}/>ローカル処理<span className="recommended-tag">標準</span></strong><small>APIトークン不要。外部に送信せず、このブラウザ内で整えます。</small></span></label><label className={engine === 'ai' ? 'chosen' : ''}><input type="radio" name="engine" value="ai" checked={engine === 'ai'} onChange={() => setEngine('ai')}/><span><strong><AlignLeft size={16}/>AIで整文</strong><small>文脈に合わせた整文に。ご自身のAPIトークンを使用します。</small></span></label></fieldset>
      {engine === 'ai' && <div className="ai-fields"><label className="field-label">AIサービス<select value={credentials.provider} onChange={event => setCredentials({ apiKey: '', provider: event.target.value as AICredentials['provider'] })}><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="gemini">Google Gemini</option></select></label><label className="field-label">APIトークン<input type="password" value={credentials.apiKey} onChange={event => setCredentials({ ...credentials, apiKey: event.target.value })} placeholder="APIトークンを入力" autoComplete="off" spellCheck={false}/></label><label className="field-label">モデル名 <span className="optional">任意</span><input type="text" value={credentials.model || ''} onChange={event => setCredentials({ ...credentials, model: event.target.value })} placeholder="空欄で標準モデルを使用" autoComplete="off" spellCheck={false}/></label><p className="token-note"><LockKeyhole size={13}/>トークンは保存せず、この画面を開いている間だけ保持します。AIの利用料はご自身のアカウントに発生します。</p>{credentials.apiKey && <button className="text-button forget-token" onClick={() => { setCredentials({ ...credentials, apiKey: '' }); announce('APIトークンを削除しました。'); }}><RotateCcw size={13}/>トークンを削除</button>}</div>}
      <div className="privacy-details"><h3>文章とデータの扱い</h3><p>このアプリは、文章やAPIトークンをデータベース・ブラウザストレージに保存しません。ページを再読み込みすると消去されます。</p><p>{engine === 'local' ? 'ローカル処理では、決まったルールでフィラーや表記を整えます。意味の判断が必要な言い直しは残すため、仕上がりをご確認ください。' : 'AI利用時のみ、文章とトークンを本アプリのサーバー経由で選択したAIサービスへ送信します。送信先での保存・利用は各サービスの規約に従います。機密情報は所属先のルールをご確認ください。'}</p></div>
      <button className="primary-button settings-done" onClick={() => { setSettings(false); setError(''); }}><Check size={16}/>設定を閉じる</button></div></Modal>}

    {confirm && <Modal title={confirm === 'sample' ? 'サンプルを入力しますか？' : confirm === 'clear' ? '原文をクリアしますか？' : '整形結果を更新しますか？'} onClose={() => setConfirm(null)}><div className="confirm-body"><p>{confirm === 'sample' ? '入力中の原文をサンプルに置き換えます。整形後の文章は残ります。' : confirm === 'clear' ? '入力中の原文を削除します。整形後の文章は残ります。' : '手動で編集した内容を、新しい整形結果で置き換えます。必要な内容は先にコピーしてください。'}</p><div className="confirm-actions"><button className="secondary-button" onClick={() => setConfirm(null)}>キャンセル</button><button className="primary-button" onClick={() => confirm === 'sample' ? applySample() : confirm === 'clear' ? clearSource() : void clean()}>{confirm === 'sample' ? 'サンプルを入力' : confirm === 'clear' ? '原文をクリア' : '文章を整える'}</button></div></div></Modal>}
    {speakerReplace && <SpeakerReplace source={source} result={result} onApply={applySpeakerNames} onClose={() => setSpeakerReplace(false)}/>}
    {preview && <PrintPreview text={result} onClose={() => setPreview(false)}/>}
    <div className={`toast ${notice ? 'visible' : ''}`} role="status" aria-live="polite">{notice && <><Check size={16}/><span>{notice}</span></>}</div>
  </>;
}
