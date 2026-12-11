'use client';

import type { Ambulance } from '@/types/dispatch';

interface FleetStatusPanelProps {
  ambulances: Ambulance[];
}

export function FleetStatusPanel({ ambulances }: FleetStatusPanelProps) {
  const availableCount = ambulances.filter(
    (ambulance) => ambulance.status === 'available',
  ).length;
  const availableAls = ambulances.filter(
    (ambulance) =>
      ambulance.status === 'available' && ambulance.type === 'ALS',
  ).length;
  const availableBls = ambulances.filter(
    (ambulance) =>
      ambulance.status === 'available' && ambulance.type === 'BLS',
  ).length;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Hyderabad Fleet
          </h2>
          <p className="text-xs text-slate-500">
            {availableCount}/{ambulances.length} free ({availableAls} ALS,{' '}
            {availableBls} BLS)
          </p>
        </div>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
          {availableCount} Ready
        </span>
      </div>

      {ambulances.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">
          No ambulances loaded yet.
        </p>
      ) : (
        <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {ambulances.map((ambulance) => {
            const isAvailable = ambulance.status === 'available';
            return (
              <li
                key={ambulance.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {ambulance.vehicleNumber}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                        ambulance.type === 'ALS'
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {ambulance.type}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {ambulance.latitude.toFixed(4)},{' '}
                    {ambulance.longitude.toFixed(4)}
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    isAvailable
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isAvailable ? 'bg-emerald-600' : 'bg-amber-600'
                    }`}
                  />
                  {isAvailable ? 'Available' : 'Busy'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
