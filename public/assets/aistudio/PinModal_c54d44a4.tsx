import React, { useState } from 'react';
import { Delete } from 'lucide-react';

interface PinModalProps {
  title: string;
  subtitle?: string;
  onSubmit: (pin: string) => void;
  onCancel: () => void;
}

export const PinModal: React.FC<PinModalProps> = ({ title, subtitle, onSubmit, onCancel }) => {
  const [val, setVal] = useState('');

  const appendDigit = (d: string) => {
    if (val.length < 12) setVal((v) => v + d);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="slate-card w-full max-w-sm p-6 shadow-xl">
        <h3 className="font-serif-display italic text-2xl text-[var(--ink)]">{title}</h3>
        {subtitle && <p className="mt-1 text-sm text-[var(--mute)]">{subtitle}</p>}

        <div className="slate-subcard mt-4 flex h-14 items-center justify-center px-4 text-2xl font-semibold tracking-[0.4em] text-[var(--ink)] tabular-nums">
          {val ? '•'.repeat(val.length) : <span className="text-sm font-normal tracking-normal text-[var(--mute)]">Enter 4+ digits</span>}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => appendDigit(d)}
              className="slate-btn min-h-[52px] rounded-xl text-xl font-medium"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setVal('')}
            className="slate-btn min-h-[52px] rounded-xl text-sm font-medium text-[var(--mute)]"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => appendDigit('0')}
            className="slate-btn min-h-[52px] rounded-xl text-xl font-medium"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setVal((v) => v.slice(0, -1))}
            aria-label="Backspace"
            className="slate-btn flex min-h-[52px] items-center justify-center rounded-xl"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="slate-btn min-h-[46px] flex-1 rounded-xl px-4 text-base font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSubmit(val)}
            className="slate-btn-or min-h-[46px] flex-1 rounded-xl px-4 text-base font-semibold"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};

interface ConfirmModalProps {
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  message,
  confirmLabel = 'Yes',
  danger = true,
  onConfirm,
  onCancel,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
    <div className="slate-card w-full max-w-sm p-6 shadow-xl">
      <h3 className="text-lg font-medium leading-snug text-[var(--ink)]">{message}</h3>
      <div className="mt-5 flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="slate-btn min-h-[44px] rounded-xl px-5 text-base font-medium"
        >
          No
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`min-h-[44px] rounded-xl px-5 text-base font-semibold text-white active:opacity-85 ${
            danger ? 'bg-[#c63d2b]' : 'bg-[var(--or)]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  </div>
);
