'use client';

import { useId, useState } from 'react';
import { extractApiError, fetchBookingById } from '@/lib/api-client';
import {
  Booking,
  BookingPriority,
  BookingStatus,
  BookingStatusHistory,
  CANCELLABLE_STATUSES,
  NEXT_STATUS_MAP,
  STATUS_LABELS,
} from '@/types/dispatch';

interface BookingCardProps {
  booking: Booking;
  busyAction: 'assign' | 'advance' | 'cancel' | null;
  errorMessage: string | null;
  onDismissError: (bookingId: string) => void;
  onAssign: (bookingId: string) => Promise<void>;
  onAdvanceStatus: (bookingId: string, nextStatus: BookingStatus) => Promise<void>;
  onCancel: (bookingId: string) => Promise<void>;
}

const PRIORITY_STYLES: Record<
  BookingPriority,
  { badge: string; label: string }
> = {
  critical: {
    badge: 'bg-red-600 text-white ring-1 ring-red-700',
    label: 'CRITICAL',
  },
  urgent: {
    badge: 'bg-amber-500 text-slate-950 ring-1 ring-amber-600',
    label: 'URGENT',
  },
  normal: {
    badge: 'bg-slate-200 text-slate-800 ring-1 ring-slate-300',
    label: 'NORMAL',
  },
};

const STATUS_STYLES: Record<
  BookingStatus,
  { border: string; pill: string }
> = {
  requested: {
    border: 'border-l-rose-500',
    pill: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200',
  },
  assigned: {
    border: 'border-l-blue-600',
    pill: 'bg-blue-50 text-blue-800 ring-1 ring-blue-200',
  },
  en_route: {
    border: 'border-l-indigo-600',
    pill: 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200',
  },
  at_pickup: {
    border: 'border-l-amber-500',
    pill: 'bg-amber-50 text-amber-900 ring-1 ring-amber-200',
  },
  to_hospital: {
    border: 'border-l-purple-600',
    pill: 'bg-purple-50 text-purple-800 ring-1 ring-purple-200',
  },
  completed: {
    border: 'border-l-emerald-600',
    pill: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  },
  cancelled: {
    border: 'border-l-slate-400',
    pill: 'bg-slate-100 text-slate-700 ring-1 ring-slate-300',
  },
};

const LINEAR_STAGES: BookingStatus[] = [
  'requested',
  'assigned',
  'en_route',
  'at_pickup',
  'to_hospital',
  'completed',
];

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function BookingCard({
  booking,
  busyAction,
  errorMessage,
  onDismissError,
  onAssign,
  onAdvanceStatus,
  onCancel,
}: BookingCardProps) {
  const historyPanelId = useId();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<
    BookingStatusHistory[] | null
  >(booking.statusHistory ?? null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const priorityStyle = PRIORITY_STYLES[booking.priority];
  const statusStyle = STATUS_STYLES[booking.status];
  const nextStatus = NEXT_STATUS_MAP[booking.status];
  const isCancellable = CANCELLABLE_STATUSES.has(booking.status);
  const isBusy = busyAction !== null;
  const stageIndex = LINEAR_STAGES.indexOf(booking.status);

  const toggleHistory = async () => {
    const nextOpen = !historyOpen;
    setHistoryOpen(nextOpen);
    if (!nextOpen) return;

    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const detail = await fetchBookingById(booking.id);
      setHistoryItems(detail.statusHistory ?? []);
    } catch (error: unknown) {
      setHistoryError(extractApiError(error).message);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <article
      className={`rounded-xl border border-slate-200 border-l-4 ${statusStyle.border} bg-white p-4 shadow-sm transition`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-bold tracking-wider ${priorityStyle.badge}`}
            >
              {priorityStyle.label}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle.pill}`}
            >
              {STATUS_LABELS[booking.status]}
            </span>
            <span className="font-mono text-xs text-slate-400">
              #{booking.id.slice(0, 8)}
            </span>
          </div>

          <h3 className="mt-2 text-base font-semibold text-slate-900">
            {booking.patientName}
          </h3>
          <p className="text-xs text-slate-600">
            <span className="font-mono">{booking.phone}</span>
            {' · '}
            <span>Created {formatTime(booking.createdAt)}</span>
          </p>
        </div>

        {booking.assignedAmbulance ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-right">
            <p className="font-mono text-xs font-bold text-slate-900">
              {booking.assignedAmbulance.vehicleNumber}
            </p>
            <p className="text-[11px] text-slate-600">
              {booking.assignedAmbulance.type}
              {booking.etaMinutes !== null
                ? ` · ETA ~${booking.etaMinutes} min`
                : ''}
            </p>
          </div>
        ) : (
          <span className="rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-500">
            Unassigned
          </span>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-2 rounded-lg bg-slate-50/80 px-3 py-2 text-xs sm:grid-cols-2">
        <div>
          <dt className="font-medium text-slate-500">Destination hospital</dt>
          <dd className="font-medium text-slate-900">
            {booking.destinationHospital}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Pickup coordinates</dt>
          <dd className="font-mono text-slate-800">
            {booking.pickupLat.toFixed(4)}, {booking.pickupLng.toFixed(4)}
          </dd>
        </div>
      </dl>

      {booking.status === 'cancelled' ? (
        <div className="mt-3 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-600">
          Trip cancelled
        </div>
      ) : (
        <div
          aria-label={`Trip progress: step ${stageIndex + 1} of ${LINEAR_STAGES.length}, ${STATUS_LABELS[booking.status]}`}
          className="mt-3"
        >
          <ol className="grid grid-cols-6 gap-1">
            {LINEAR_STAGES.map((stage, index) => {
              const isDone = index < stageIndex;
              const isCurrent = index === stageIndex;
              return (
                <li key={stage} className="min-w-0">
                  <div
                    className={`h-1.5 rounded-full ${
                      isDone
                        ? 'bg-emerald-500'
                        : isCurrent
                          ? 'bg-blue-600'
                          : 'bg-slate-200'
                    }`}
                  />
                  <span
                    className={`mt-1 block truncate text-[10px] ${
                      isCurrent
                        ? 'font-semibold text-slate-900'
                        : isDone
                          ? 'text-emerald-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {STATUS_LABELS[stage]}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => onDismissError(booking.id)}
            aria-label={`Dismiss error for ${booking.patientName}`}
            className="shrink-0 font-semibold text-red-900 underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {booking.status === 'requested' ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                void onAssign(booking.id);
              }}
              aria-label={`Assign Ambulance for ${booking.patientName}`}
              className="min-h-9 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busyAction === 'assign' ? 'Assigning...' : 'Assign Ambulance'}
            </button>
          ) : null}

          {booking.status !== 'requested' && nextStatus ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                void onAdvanceStatus(booking.id, nextStatus);
              }}
              aria-label={`Move ${booking.patientName} to ${STATUS_LABELS[nextStatus]}`}
              className="min-h-9 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busyAction === 'advance'
                ? 'Updating...'
                : `Move to ${STATUS_LABELS[nextStatus]}`}
            </button>
          ) : null}

          {isCancellable ? (
            confirmingCancel ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
                <span className="text-[11px] font-medium text-red-900">
                  Cancel trip?
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setConfirmingCancel(false);
                    void onCancel(booking.id);
                  }}
                  aria-label={`Confirm cancel booking for ${booking.patientName}`}
                  className="min-h-7 rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busyAction === 'cancel' ? 'Cancelling...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmingCancel(false)}
                  aria-label={`Keep booking for ${booking.patientName}`}
                  className="min-h-7 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmingCancel(true)}
                aria-label={`Cancel booking for ${booking.patientName}`}
                className="min-h-9 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busyAction === 'cancel' ? 'Cancelling...' : 'Cancel'}
              </button>
            )
          ) : null}
        </div>

        <button
          type="button"
          aria-expanded={historyOpen}
          aria-controls={historyPanelId}
          onClick={() => {
            void toggleHistory();
          }}
          className="min-h-9 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
        >
          {historyOpen ? 'Hide Timeline' : 'Timeline'}
        </button>
      </div>

      {historyOpen ? (
        <div
          id={historyPanelId}
          className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
        >
          {historyLoading ? (
            <p className="text-slate-500">Loading status history...</p>
          ) : historyError ? (
            <p role="alert" className="text-red-700">
              {historyError}
            </p>
          ) : !historyItems || historyItems.length === 0 ? (
            <p className="text-slate-500">No history records found.</p>
          ) : (
            <ol className="space-y-1.5">
              {historyItems.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between text-slate-700"
                >
                  <span>
                    {entry.fromStatus
                      ? `${STATUS_LABELS[entry.fromStatus]} → ${STATUS_LABELS[entry.toStatus]}`
                      : `Created (${STATUS_LABELS[entry.toStatus]})`}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {formatTime(entry.changedAt)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : null}
    </article>
  );
}
