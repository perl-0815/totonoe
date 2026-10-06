'use client';

import { useState } from 'react';
import { AlignLeft, Check, ChevronDown, Leaf, MessageSquare, PenLine, Users, type LucideIcon } from 'lucide-react';
import { MODES } from '@/lib/editor';
import type { CleaningMode } from '@/lib/types';
import { Modal } from './modal';

export const MODE_ICONS: Record<CleaningMode, LucideIcon> = {
  clean: Leaf,
  readable: AlignLeft,
  interview: MessageSquare,
  feedback: PenLine,
  meeting: Users,
};

export function MobileModePicker({ value, disabled, onChange }: {
  value: CleaningMode;
  disabled: boolean;
  onChange: (mode: CleaningMode) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = MODES.find(mode => mode.id === value)!;
  const SelectedIcon = MODE_ICONS[value];

  return <>
    <div className="mobile-mode-select">
      <span>整え方</span>
      <button
        type="button"
        className="mode-picker-trigger"
        aria-label={`整え方：${selected.label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <SelectedIcon size={16} aria-hidden="true" />
        <span>{selected.label}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
    </div>
    {open && <Modal title="整え方を選択" onClose={() => setOpen(false)} className="mode-picker-modal" initialFocus=".mode-picker-option[aria-pressed=true]">
      <div className="mode-picker-options" role="group" aria-label="整形モード">
        {MODES.map(mode => {
          const Icon = MODE_ICONS[mode.id];
          return <button
            key={mode.id}
            type="button"
            className="mode-picker-option"
            aria-label={mode.label}
            aria-describedby={`mode-description-${mode.id}`}
            aria-pressed={value === mode.id}
            disabled={disabled}
            onClick={() => { if (mode.id !== value) onChange(mode.id); setOpen(false); }}
          >
            <Icon size={19} aria-hidden="true" />
            <span><strong>{mode.label}</strong><small id={`mode-description-${mode.id}`}>{mode.description}</small></span>
            {value === mode.id && <Check className="mode-picker-check" size={17} aria-hidden="true" />}
          </button>;
        })}
      </div>
    </Modal>}
  </>;
}
