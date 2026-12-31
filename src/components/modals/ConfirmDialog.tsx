import React, { useEffect, useRef } from 'react';
import { AlertTriangle, X } from '../common/AppPixelIcon';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Accessible native <dialog> confirmation prompt for destructive actions. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="saas-confirm-dialog"
      aria-labelledby="saas-confirm-title"
      aria-describedby="saas-confirm-desc"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onCancel();
      }}
    >
      {open && (
        <div className="saas-confirm-surface">
          <div className="saas-confirm-head">
            <span className={`saas-confirm-icon ${danger ? 'is-danger' : ''}`} aria-hidden="true">
              <AlertTriangle size={16} strokeWidth={2} />
            </span>
            <h2 id="saas-confirm-title" className="saas-confirm-title">
              {title}
            </h2>
            <button
              type="button"
              className="saas-confirm-close"
              onClick={onCancel}
              aria-label="Close warning dialog"
            >
              <X size={14} />
            </button>
          </div>

          <p id="saas-confirm-desc" className="saas-confirm-msg">
            {message}
          </p>

          <div className="saas-confirm-actions">
            <button type="button" className="saas-confirm-btn" onClick={onCancel}>
              {cancelLabel}
            </button>
            <button
              type="button"
              className={`saas-confirm-btn ${danger ? 'is-danger' : 'is-primary'}`}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
};

export default ConfirmDialog;
