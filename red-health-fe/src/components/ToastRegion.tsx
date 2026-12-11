'use client';

import { useEffect, useRef } from 'react';

export type ToastTone = 'success' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastRegionProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  onPauseTimer: (id: string, paused: boolean) => void;
}

const TONE_STYLES: Record<
  ToastTone,
  { container: string; badge: string; label: string }
> = {
  success: {
    container: 'border-emerald-200 bg-white text-slate-900',
    badge: 'bg-emerald-100 text-emerald-800',
    label: 'Done',
  },
  info: {
    container: 'border-blue-200 bg-white text-slate-900',
    badge: 'bg-blue-100 text-blue-800',
    label: 'Update',
  },
  warning: {
    container: 'border-amber-300 bg-amber-50 text-slate-900',
    badge: 'bg-amber-200 text-amber-900',
    label: 'Notice',
  },
};

export function ToastRegion({
  toasts,
  onDismiss,
  onPauseTimer,
}: ToastRegionProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof el.showPopover !== 'function') {
      return;
    }

    if (toasts.length > 0) {
      if (!el.matches(':popover-open')) {
        el.showPopover();
      }
    } else if (el.matches(':popover-open')) {
      el.hidePopover();
    }
  }, [toasts.length]);

  const latestToast = toasts[toasts.length - 1];
  const announcement = latestToast
    ? `${latestToast.title}${latestToast.description ? `. ${latestToast.description}` : ''}${latestToast.actionLabel ? '. Actions available' : ''}`
    : '';

  return (
    <>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div
        ref={containerRef}
        popover="manual"
        role="region"
        aria-label="Notifications"
        className={`toast-stack flex flex-col gap-2 ${
          toasts.length === 0 ? 'hidden' : ''
        }`}
      >
        {toasts.map((toast) => {
          const style = TONE_STYLES[toast.tone];
          return (
            <div
              key={toast.id}
              onMouseEnter={() => onPauseTimer(toast.id, true)}
              onMouseLeave={() => onPauseTimer(toast.id, false)}
              onFocus={() => onPauseTimer(toast.id, true)}
              onBlur={() => onPauseTimer(toast.id, false)}
              className={`toast-item rounded-xl border p-3.5 shadow-lg ${style.container}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${style.badge}`}
                    >
                      {style.label}
                    </span>
                    <p className="text-xs font-semibold text-slate-900">
                      {toast.title}
                    </p>
                  </div>
                  {toast.description ? (
                    <p className="mt-1 text-xs text-slate-600">
                      {toast.description}
                    </p>
                  ) : null}

                  {toast.actionLabel && toast.onAction ? (
                    <button
                      type="button"
                      onClick={() => {
                        toast.onAction?.();
                        onDismiss(toast.id);
                      }}
                      className="mt-2 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
                    >
                      {toast.actionLabel}
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  aria-label={`Close notification: ${toast.title}`}
                  className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  Close
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
