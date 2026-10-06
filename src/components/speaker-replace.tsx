'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Replace } from 'lucide-react';
import { listSpeakers, validateSpeakerName } from '@/lib/speakers';
import { Modal } from './modal';
import './speaker-replace.css';

type Props = {
  source: string;
  result: string;
  onApply: (replacements: ReadonlyMap<string, string>) => string | null;
  onClose: () => void;
};

export function SpeakerReplace({ source, result, onApply, onClose }: Props) {
  const speakers = useMemo(() => {
    const names = new Map<string, { name: string; sourceCount: number; resultCount: number }>();
    for (const speaker of listSpeakers(source)) names.set(speaker.name, { name: speaker.name, sourceCount: speaker.count, resultCount: 0 });
    for (const speaker of listSpeakers(result)) {
      const row = names.get(speaker.name);
      if (row) row.resultCount = speaker.count;
      else names.set(speaker.name, { name: speaker.name, sourceCount: 0, resultCount: speaker.count });
    }
    return [...names.values()];
  }, [source, result]);
  const [drafts, setDrafts] = useState(() => new Map(speakers.map(speaker => [speaker.name, speaker.name])));
  const [applyError, setApplyError] = useState('');
  const changes = new Map<string, string>();
  const errors = new Map<string, string>();
  for (const speaker of speakers) {
    const value = (drafts.get(speaker.name) ?? speaker.name).trim();
    // Leave existing labels alone unless the user edits them.
    if (value === speaker.name) continue;
    const error = validateSpeakerName(value);
    if (error) errors.set(speaker.name, error);
    else changes.set(speaker.name, value);
  }
  const changedCount = speakers.reduce((count, speaker) => count + (changes.has(speaker.name) ? speaker.sourceCount + speaker.resultCount : 0), 0);

  return <Modal title="話者名を置換" onClose={onClose} className="speaker-replace-modal" initialFocus={speakers.length ? '.speaker-name-input' : undefined}>
    <form className="speaker-replace-form" onSubmit={event => {
      event.preventDefault();
      if (errors.size || !changes.size) return;
      setApplyError(onApply(changes) ?? '');
    }}>
      <div className="speaker-replace-body">
        <p className="speaker-scope">原文と整形後の話者名を一括で変更します。発言の本文は変わりません。</p>
        {speakers.length ? <>
          <div className="speaker-list">
            {speakers.map((speaker, index) => <div className="speaker-row" key={speaker.name}>
              <div className="speaker-before"><strong>{speaker.name}</strong><small>{speaker.sourceCount ? `原文 ${speaker.sourceCount}件` : ''}{speaker.sourceCount && speaker.resultCount ? ' · ' : ''}{speaker.resultCount ? `整形後 ${speaker.resultCount}件` : ''}</small></div>
              <ArrowRight size={16} aria-hidden="true" className="speaker-arrow" />
              <div className="speaker-after">
                <label className="speaker-input-label" htmlFor={`speaker-name-${index}`}>{speaker.name} の変更後の名前</label>
                <input id={`speaker-name-${index}`} className="speaker-name-input" value={drafts.get(speaker.name) ?? speaker.name} autoComplete="off" spellCheck={false} maxLength={30} aria-invalid={errors.has(speaker.name)} aria-describedby={errors.has(speaker.name) ? `speaker-error-${index}` : undefined}
                  onKeyDown={event => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}
                  onChange={event => { setDrafts(previous => new Map(previous).set(speaker.name, event.target.value)); setApplyError(''); }} />
                {errors.has(speaker.name) && <p className="speaker-field-error" id={`speaker-error-${index}`}>{errors.get(speaker.name)}</p>}
              </div>
            </div>)}
          </div>
          <p className="speaker-format-note">話者名だけの行には、識別できるよう「：」を付けます。</p>
        </> : <div className="speaker-empty"><strong>話者名が見つかりませんでした</strong><p>「話者1：発言内容」のように、行頭に話者名を付けてください。</p></div>}
        {applyError && <p className="inline-error" role="alert">{applyError}</p>}
      </div>
      <div className="speaker-replace-footer">
        <span className="speaker-change-count" role="status">{changes.size ? `${changes.size}人・${changedCount}箇所を変更` : '変更する名前を入力'}</span>
        <div className="speaker-replace-actions"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="submit" className="primary-button" disabled={!changes.size || errors.size > 0}><Replace size={16} aria-hidden="true" />まとめて置換</button></div>
      </div>
    </form>
  </Modal>;
}
