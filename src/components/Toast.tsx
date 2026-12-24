import { useEffect } from 'react';
import type { Toast as Message } from '../lib/store';
import { CloseIcon } from '../lib/icons';
import { dropEcho } from './shared/echo';

interface ToastProps {
  toast: Message | null;
  onDismiss: (id: number) => void;
}

/** One line at the bottom: what just happened, and the way back. */
export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => onDismiss(toast.id), toast.stays ? 60_000 : toast.action ? 10_000 : 5_000);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div className="cp-toast-place" role="status" aria-live="polite">
      {toast && (
        <div className="cp-toast" key={toast.id}>
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              className="cp-toast-action"
              onClick={() => {
                onDismiss(toast.id);
                toast.action!.run();
                // Redo comes in the place of Undo.
                dropEcho();
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            className="cp-toast-close"
            onClick={() => {
              onDismiss(toast.id);
              dropEcho();
            }}
            aria-label="Dismiss"
          >
            <CloseIcon size={12} />
          </button>
        </div>
      )}
    </div>
  );
}
