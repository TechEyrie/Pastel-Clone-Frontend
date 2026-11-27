"use client";

import { useEffect, useState } from "react";

export function NameDialog({
  open,
  initial,
  title = "Who is reviewing?",
  description = "Your name appears on every comment you leave. It is stored with the card — no account needed.",
  label = "Your name",
  placeholder = "Alex Morgan",
  maxLength = 60,
  confirm = "Continue",
  onClose,
  onSave,
}: {
  open: boolean;
  initial: string;
  title?: string;
  description?: string;
  label?: string;
  placeholder?: string;
  maxLength?: number;
  confirm?: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [value, setValue] = useState(initial);

  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);

  if (!open) return null;

  const save = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    onSave(trimmed);
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" style={{ width: 420 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
        </div>
        <div className="modal-body">
          <div className="field">
            <label htmlFor="reviewer-name">{label}</label>
            <input
              id="reviewer-name"
              className="input"
              value={value}
              autoFocus
              maxLength={maxLength}
              placeholder={placeholder}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
                if (e.key === "Escape") onClose();
              }}
            />
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <div className="grow" />
          <button type="button" className="btn btn-primary" onClick={save} disabled={!value.trim()}>
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
