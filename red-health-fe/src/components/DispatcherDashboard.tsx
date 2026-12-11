'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  assignAmbulance,
  extractApiError,
  fetchAmbulances,
  fetchBookings,
  fetchBookingsSummary,
  updateBookingStatus,
} from '@/lib/api-client';
import {
  ACTIVE_STATUSES,
  Ambulance,
  Booking,
  BookingPriority,
  BookingStatus,
  DailyBookingSummary,
  STATUS_LABELS,
} from '@/types/dispatch';
import { BookingCard } from './BookingCard';
import { CreateBookingForm } from './CreateBookingForm';
import { FleetStatusPanel } from './FleetStatusPanel';
import { ToastItem, ToastRegion } from './ToastRegion';

const POLL_INTERVAL_MS = 3500;
const TOAST_DURATION_MS = 5000;

const PRIORITY_RANK: Record<BookingPriority, number> = {
  critical: 1,
  urgent: 2,
  normal: 3,
};

type StatusFilter = 'active' | 'all' | BookingStatus;
type PriorityFilter = 'all' | BookingPriority;
type ViewMode = 'priority' | 'grouped';

function sortBookingsCriticalFirst(bookings: Booking[]): Booking[] {
  return [...bookings].sort((a, b) => {
    const rankDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (rankDiff !== 0) return rankDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function DispatcherDashboard() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [summary, setSummary] = useState<DailyBookingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pollingPaused, setPollingPaused] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('priority');

  const [busyByBooking, setBusyByBooking] = useState<
    Record<string, 'assign' | 'advance' | 'cancel' | null>
  >({});
  const [errorByBooking, setErrorByBooking] = useState<Record<string, string>>(
    {},
  );

  const isFetchingRef = useRef(false);

  const loadDashboardData = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    try {
      const [bookingsResponse, ambulancesList, summaryResponse] =
        await Promise.all([
          fetchBookings({ page: 1, limit: 100 }),
          fetchAmbulances(),
          fetchBookingsSummary(),
        ]);
      setBookings(sortBookingsCriticalFirst(bookingsResponse.data));
      setAmbulances(ambulancesList);
      setSummary(summaryResponse);
      setGlobalError(null);
      setLastSyncedAt(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    } catch (error: unknown) {
      setGlobalError(extractApiError(error).message);
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    await loadDashboardData();
  }, [loadDashboardData]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void loadDashboardData();
    }, 0);

    return () => {
      window.clearTimeout(initialTimer);
    };
  }, [loadDashboardData]);

  useEffect(() => {
    if (pollingPaused) return;

    const timer = window.setInterval(() => {
      void loadDashboardData();
    }, POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [pollingPaused, loadDashboardData]);

  const dismissToast = useCallback((id: string) => {
    const existingTimer = toastTimersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const startToastTimer = useCallback(
    (id: string) => {
      const existingTimer = toastTimersRef.current.get(id);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
      }, TOAST_DURATION_MS);
      toastTimersRef.current.set(id, timerId);
    },
    [],
  );

  const pauseToastTimer = useCallback(
    (id: string, paused: boolean) => {
      if (paused) {
        const existingTimer = toastTimersRef.current.get(id);
        if (existingTimer !== undefined) {
          window.clearTimeout(existingTimer);
          toastTimersRef.current.delete(id);
        }
      } else {
        startToastTimer(id);
      }
    },
    [startToastTimer],
  );

  const addToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, ...toast }]);
      startToastTimer(id);
    },
    [startToastTimer],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const handleBookingCreated = (created: Booking) => {
    setBookings((prev) => sortBookingsCriticalFirst([created, ...prev]));
    const hiddenByStatus =
      statusFilter !== 'all' &&
      statusFilter !== 'active' &&
      statusFilter !== created.status;
    const hiddenByPriority =
      priorityFilter !== 'all' && priorityFilter !== created.priority;

    if (hiddenByStatus || hiddenByPriority) {
      addToast({
        tone: 'warning',
        title: `Booking created for ${created.patientName}`,
        description:
          'It is currently hidden by your active filters on the dispatch board.',
        actionLabel: 'Reset filters',
        onAction: () => {
          setStatusFilter('active');
          setPriorityFilter('all');
        },
      });
    } else {
      addToast({
        tone: 'success',
        title: `Created ${created.priority} booking`,
        description: `${created.patientName} → ${created.destinationHospital}`,
      });
    }

    void refreshAll();
  };

  const handleAssign = async (bookingId: string) => {
    setBusyByBooking((prev) => ({ ...prev, [bookingId]: 'assign' }));
    setErrorByBooking((prev) => {
      const copy = { ...prev };
      delete copy[bookingId];
      return copy;
    });

    try {
      const updated = await assignAmbulance(bookingId);
      addToast({
        tone: 'success',
        title: updated.assignedAmbulance
          ? `Dispatched ${updated.assignedAmbulance.vehicleNumber} (${updated.assignedAmbulance.type})`
          : 'Ambulance assigned',
        description: `${updated.patientName}${updated.etaMinutes !== null ? ` · ETA ~${updated.etaMinutes} min` : ''} · Patient SMS queued`,
      });
      await refreshAll();
    } catch (error: unknown) {
      const parsed = extractApiError(error);
      setErrorByBooking((prev) => ({ ...prev, [bookingId]: parsed.message }));
    } finally {
      setBusyByBooking((prev) => ({ ...prev, [bookingId]: null }));
    }
  };

  const handleAdvanceStatus = async (
    bookingId: string,
    nextStatus: BookingStatus,
  ) => {
    setBusyByBooking((prev) => ({ ...prev, [bookingId]: 'advance' }));
    setErrorByBooking((prev) => {
      const copy = { ...prev };
      delete copy[bookingId];
      return copy;
    });

    try {
      const updated = await updateBookingStatus(bookingId, nextStatus);
      addToast({
        tone: 'success',
        title: `${updated.patientName} → ${STATUS_LABELS[updated.status]}`,
        description:
          updated.status === 'completed'
            ? 'Ambulance released back to fleet · Completion SMS queued'
            : undefined,
      });
      await refreshAll();
    } catch (error: unknown) {
      const parsed = extractApiError(error);
      setErrorByBooking((prev) => ({ ...prev, [bookingId]: parsed.message }));
    } finally {
      setBusyByBooking((prev) => ({ ...prev, [bookingId]: null }));
    }
  };

  const handleCancel = async (bookingId: string) => {
    setBusyByBooking((prev) => ({ ...prev, [bookingId]: 'cancel' }));
    setErrorByBooking((prev) => {
      const copy = { ...prev };
      delete copy[bookingId];
      return copy;
    });

    try {
      const updated = await updateBookingStatus(bookingId, 'cancelled');
      addToast({
        tone: 'info',
        title: `Cancelled booking for ${updated.patientName}`,
        description: updated.assignedAmbulanceId
          ? 'Assigned ambulance released back to available fleet.'
          : undefined,
      });
      await refreshAll();
    } catch (error: unknown) {
      const parsed = extractApiError(error);
      setErrorByBooking((prev) => ({ ...prev, [bookingId]: parsed.message }));
    } finally {
      setBusyByBooking((prev) => ({ ...prev, [bookingId]: null }));
    }
  };

  const dismissCardError = (bookingId: string) => {
    setErrorByBooking((prev) => {
      const copy = { ...prev };
      delete copy[bookingId];
      return copy;
    });
  };

  const filteredBookings = useMemo(() => {
    return bookings.filter((booking) => {
      if (statusFilter === 'active') {
        if (!ACTIVE_STATUSES.includes(booking.status)) return false;
      } else if (statusFilter !== 'all' && booking.status !== statusFilter) {
        return false;
      }

      if (priorityFilter !== 'all' && booking.priority !== priorityFilter) {
        return false;
      }

      return true;
    });
  }, [bookings, statusFilter, priorityFilter]);

  const activeBookings = useMemo(
    () => bookings.filter((b) => ACTIVE_STATUSES.includes(b.status)),
    [bookings],
  );
  const criticalActiveCount = useMemo(
    () => activeBookings.filter((b) => b.priority === 'critical').length,
    [activeBookings],
  );
  const unassignedCount = useMemo(
    () => bookings.filter((b) => b.status === 'requested').length,
    [bookings],
  );
  const availableFleetCount = useMemo(
    () => ambulances.filter((a) => a.status === 'available').length,
    [ambulances],
  );

  const groupedSections = useMemo(() => {
    const order: BookingStatus[] =
      statusFilter === 'active'
        ? ACTIVE_STATUSES
        : [
            ...ACTIVE_STATUSES,
            'completed',
            'cancelled',
          ];

    return order
      .map((status) => ({
        status,
        items: filteredBookings.filter((b) => b.status === status),
      }))
      .filter((section) => section.items.length > 0);
  }, [filteredBookings, statusFilter]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-600 font-mono text-sm font-bold text-white shadow-sm"
            >
              RD
            </span>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                RED.Health RapidDispatch
              </h1>
              <p className="text-xs text-slate-500">
                Hyderabad Emergency Ambulance Dispatch Console
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  pollingPaused
                    ? 'bg-slate-400'
                    : refreshing
                      ? 'bg-blue-500'
                      : 'bg-emerald-500'
                }`}
              />
              <span>
                {pollingPaused
                  ? 'Polling paused'
                  : `Live polling (${POLL_INTERVAL_MS / 1000}s)`}
                {lastSyncedAt ? ` · ${lastSyncedAt}` : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setPollingPaused((prev) => !prev)}
              aria-pressed={pollingPaused}
              className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {pollingPaused ? 'Resume Polling' : 'Pause Polling'}
            </button>

            <button
              type="button"
              onClick={() => {
                void refreshAll();
              }}
              className="min-h-9 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Refresh Now
            </button>
          </div>
        </div>
      </header>

      <ToastRegion
        toasts={toasts}
        onDismiss={dismissToast}
        onPauseTimer={pauseToastTimer}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {globalError ? (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div>
              <p className="font-semibold">Backend Connection Error</p>
              <p className="text-xs text-red-800">{globalError}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                void refreshAll();
              }}
              className="shrink-0 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
            >
              Retry
            </button>
          </div>
        ) : null}

        <section
          aria-label="Dispatch summary metrics"
          className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Active Trips</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {activeBookings.length}
            </p>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 shadow-sm">
            <p className="text-xs font-medium text-red-800">Critical Active</p>
            <p className="mt-1 text-2xl font-bold text-red-700">
              {criticalActiveCount}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm">
            <p className="text-xs font-medium text-amber-900">
              Awaiting Dispatch
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-800">
              {unassignedCount}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm">
            <p className="text-xs font-medium text-emerald-900">
              Available Fleet
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-800">
              {availableFleetCount}/{ambulances.length}
            </p>
          </div>
          <div className="col-span-2 rounded-xl border border-blue-200 bg-blue-50/50 p-4 shadow-sm sm:col-span-1">
            <p className="text-xs font-medium text-blue-900">
              Avg Req → Pickup
            </p>
            <p className="mt-1 text-2xl font-bold text-blue-800">
              {summary?.averageMinutesToPickup !== null &&
              summary?.averageMinutesToPickup !== undefined
                ? `${summary.averageMinutesToPickup}m`
                : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-blue-700">
              {summary ? `${summary.totalToday} today` : 'Today'}
            </p>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="space-y-6 lg:col-span-4">
            <CreateBookingForm onCreated={handleBookingCreated} />
            <FleetStatusPanel ambulances={ambulances} />
          </aside>

          <section
            aria-labelledby="dispatch-board-heading"
            className="lg:col-span-8"
          >
            <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    id="dispatch-board-heading"
                    className="text-base font-semibold text-slate-900"
                  >
                    Dispatch Board
                  </h2>
                  <p className="text-xs text-slate-500">
                    Critical bookings are pinned at the top. Showing{' '}
                    {filteredBookings.length} booking
                    {filteredBookings.length === 1 ? '' : 's'}.
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    aria-pressed={viewMode === 'priority'}
                    onClick={() => setViewMode('priority')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      viewMode === 'priority'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Priority Order
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'grouped'}
                    onClick={() => setViewMode('grouped')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      viewMode === 'grouped'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Group by Status
                  </button>
                </div>
              </div>

              <search className="mt-3 border-t border-slate-100 pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="status-filter"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Status filter
                    </label>
                    <select
                      id="status-filter"
                      name="statusFilter"
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(e.target.value as StatusFilter)
                      }
                      className="mt-1 block w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                    >
                      <option value="active">Active bookings only</option>
                      <option value="all">
                        All bookings (including completed/cancelled)
                      </option>
                      <option value="requested">Requested</option>
                      <option value="assigned">Assigned</option>
                      <option value="en_route">En Route</option>
                      <option value="at_pickup">At Pickup</option>
                      <option value="to_hospital">To Hospital</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="priority-filter"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Priority filter
                    </label>
                    <select
                      id="priority-filter"
                      name="priorityFilter"
                      value={priorityFilter}
                      onChange={(e) =>
                        setPriorityFilter(e.target.value as PriorityFilter)
                      }
                      className="mt-1 block w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                    >
                      <option value="all">All priorities</option>
                      <option value="critical">Critical only</option>
                      <option value="urgent">Urgent only</option>
                      <option value="normal">Normal only</option>
                    </select>
                  </div>
                </div>
              </search>
            </div>

            {loading ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                Loading dispatch board...
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <p className="text-sm font-medium text-slate-700">
                  No bookings match the current filters.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Create a new emergency booking on the left or switch filters to
                  view completed trips.
                </p>
              </div>
            ) : viewMode === 'priority' ? (
              <div className="space-y-3">
                {filteredBookings.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    busyAction={busyByBooking[booking.id] ?? null}
                    errorMessage={errorByBooking[booking.id] ?? null}
                    onDismissError={dismissCardError}
                    onAssign={handleAssign}
                    onAdvanceStatus={handleAdvanceStatus}
                    onCancel={handleCancel}
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-6">
                {groupedSections.map((group) => (
                  <div key={group.status} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-800">
                        {STATUS_LABELS[group.status]}
                      </h3>
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {group.items.map((booking) => (
                        <BookingCard
                          key={booking.id}
                          booking={booking}
                          busyAction={busyByBooking[booking.id] ?? null}
                          errorMessage={errorByBooking[booking.id] ?? null}
                          onDismissError={dismissCardError}
                          onAssign={handleAssign}
                          onAdvanceStatus={handleAdvanceStatus}
                          onCancel={handleCancel}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
