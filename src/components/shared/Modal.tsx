import { useRef, type ReactNode } from 'react';
import { useMedia } from '../../lib/hooks';
import { CloseIcon } from '../../lib/icons';
import type { Undo } from './useLive';
import { useWindow } from './useWindow';

interface ModalProps {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  /** Extra class on the `.cp-modal-content` element (e.g. `cp-modal-wide`). */
  size?: 'sm' | 'md' | 'lg';
  /** It saves by itself: “Done” in place of the cross. */
  live?: boolean;
  /** What gets the focus; the window itself when it isn't said. */
  first?: () => HTMLElement | null | undefined;
  undo?: Undo;
}

export function Modal({ title, children, footer, onClose, size = 'md', live = false, first, undo }: ModalProps) {
  const box = useRef<HTMLDivElement>(null);
  const { close, shade } = useWindow(box, { onClose, first, undo });
  const touch = useMedia('(pointer: coarse)');

  /** Nothing waits to be saved, so Enter is “Done”; on a touch screen it puts the keyboard away first. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    const field = e.target as HTMLElement;
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (!e.ctrlKey && !e.metaKey && !field.matches('input:not([type=checkbox]):not([type=color])')) return;
    e.preventDefault();
    if (touch) field.blur();
    else close();
  };

  return (
    <div className="cp-modal-overlay" {...shade}>
      <div
        ref={box}
        tabIndex={-1}
        className={`cp-modal-content cp-modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={live ? onKeyDown : undefined}
      >
        <div className="cp-modal-header">
          <span className="cp-modal-title" dir="auto">{title}</span>
          {live ? (
            <button type="button" className="cp-btn cp-btn-primary" onClick={close}>
              Done
            </button>
          ) : (
            <button type="button" className="cp-modal-close-btn" onClick={close} aria-label="Close">
              <CloseIcon />
            </button>
          )}
        </div>
        <div className="cp-modal-body">{children}</div>
        {footer && <div className="cp-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
