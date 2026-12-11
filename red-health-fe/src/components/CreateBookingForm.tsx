'use client';

import { useId, useRef, useState } from 'react';
import { createBooking, extractApiError } from '@/lib/api-client';
import {
  Booking,
  BookingPriority,
  HYDERABAD_PRESETS,
  HyderabadPreset,
} from '@/types/dispatch';

interface CreateBookingFormProps {
  onCreated: (booking: Booking) => void;
}

interface FormFields {
  patientName: string;
  phone: string;
  pickupLat: string;
  pickupLng: string;
  destinationHospital: string;
  priority: BookingPriority;
}

type FieldKey = keyof Omit<FormFields, 'priority'>;

type FieldErrors = Partial<Record<FieldKey, string>>;

const INITIAL_FIELDS: FormFields = {
  patientName: '',
  phone: '',
  pickupLat: '17.4327',
  pickupLng: '78.4072',
  destinationHospital: '',
  priority: 'critical',
};

function validateSingleField(key: FieldKey, value: string): string | undefined {
  const trimmed = value.trim();

  if (key === 'patientName') {
    if (!trimmed) return 'Patient name is required.';
    if (trimmed.length > 100) return 'Keep patient name under 100 characters.';
    return undefined;
  }

  if (key === 'phone') {
    if (!trimmed) return 'Contact phone number is required.';
    if (trimmed.length > 30) return 'Phone number must be 30 characters or less.';
    return undefined;
  }

  if (key === 'destinationHospital') {
    if (!trimmed) return 'Destination hospital is required.';
    if (trimmed.length > 150) {
      return 'Hospital name must be 150 characters or less.';
    }
    return undefined;
  }

  if (key === 'pickupLat') {
    if (!trimmed) return 'Pickup latitude is required.';
    const lat = Number(trimmed);
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      return 'Enter a valid latitude between -90 and 90.';
    }
    return undefined;
  }

  if (key === 'pickupLng') {
    if (!trimmed) return 'Pickup longitude is required.';
    const lng = Number(trimmed);
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      return 'Enter a valid longitude between -180 and 180.';
    }
    return undefined;
  }

  return undefined;
}

export function CreateBookingForm({ onCreated }: CreateBookingFormProps) {
  const headingId = useId();
  const [fields, setFields] = useState<FormFields>(INITIAL_FIELDS);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>(
    {},
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverDetails, setServerDetails] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const patientRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const latRef = useRef<HTMLInputElement>(null);
  const lngRef = useRef<HTMLInputElement>(null);
  const hospitalRef = useRef<HTMLInputElement>(null);

  const handleFieldChange = (key: FieldKey, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    setServerError(null);
    setServerDetails([]);

    if (errors[key]) {
      const nextErr = validateSingleField(key, value);
      setErrors((prev) => ({ ...prev, [key]: nextErr }));
    }
  };

  const handleFieldBlur = (key: FieldKey) => {
    setTouched((prev) => ({ ...prev, [key]: true }));
    const err = validateSingleField(key, fields[key]);
    setErrors((prev) => ({ ...prev, [key]: err }));
  };

  const applyPreset = (preset: HyderabadPreset) => {
    setFields((prev) => ({
      ...prev,
      pickupLat: String(preset.lat),
      pickupLng: String(preset.lng),
      destinationHospital: prev.destinationHospital || preset.hospital,
    }));
    setErrors((prev) => ({
      ...prev,
      pickupLat: undefined,
      pickupLng: undefined,
      destinationHospital: prev.destinationHospital
        ? prev.destinationHospital
        : undefined,
    }));
  };

  const focusFirstError = (nextErrors: FieldErrors) => {
    const order: Array<[FieldKey, React.RefObject<HTMLInputElement | null>]> = [
      ['patientName', patientRef],
      ['phone', phoneRef],
      ['pickupLat', latRef],
      ['pickupLng', lngRef],
      ['destinationHospital', hospitalRef],
    ];
    for (const [key, ref] of order) {
      if (nextErrors[key]) {
        ref.current?.focus();
        break;
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setServerError(null);
    setServerDetails([]);

    const keys: FieldKey[] = [
      'patientName',
      'phone',
      'pickupLat',
      'pickupLng',
      'destinationHospital',
    ];
    const nextErrors: FieldErrors = {};
    const nextTouched: Partial<Record<FieldKey, boolean>> = {};

    for (const key of keys) {
      nextTouched[key] = true;
      const err = validateSingleField(key, fields[key]);
      if (err) {
        nextErrors[key] = err;
      }
    }

    setTouched((prev) => ({ ...prev, ...nextTouched }));
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createBooking({
        patientName: fields.patientName.trim(),
        phone: fields.phone.trim(),
        pickupLat: Number(fields.pickupLat.trim()),
        pickupLng: Number(fields.pickupLng.trim()),
        destinationHospital: fields.destinationHospital.trim(),
        priority: fields.priority,
      });

      setFields((prev) => ({
        ...INITIAL_FIELDS,
        pickupLat: prev.pickupLat,
        pickupLng: prev.pickupLng,
      }));
      setErrors({});
      setTouched({});
      onCreated(created);
    } catch (error: unknown) {
      const parsed = extractApiError(error);
      setServerError(parsed.message);
      setServerDetails(parsed.details);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2
            id={headingId}
            className="text-base font-semibold text-slate-900"
          >
            New Emergency Booking
          </h2>
          <p className="text-xs text-slate-500">
            Creates a request ready for immediate ambulance dispatch.
          </p>
        </div>
        <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
          Intake
        </span>
      </div>

      {serverError ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <p className="font-semibold">{serverError}</p>
          {serverDetails.length > 1 ? (
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {serverDetails.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <form
        aria-labelledby={headingId}
        method="POST"
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        noValidate
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="patientName"
            className="block text-sm font-medium text-slate-700"
          >
            Patient name <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            ref={patientRef}
            id="patientName"
            name="patientName"
            type="text"
            autoComplete="name"
            required
            value={fields.patientName}
            onChange={(e) => handleFieldChange('patientName', e.target.value)}
            onBlur={() => handleFieldBlur('patientName')}
            aria-invalid={Boolean(touched.patientName && errors.patientName)}
            aria-describedby={
              errors.patientName ? 'patientName-error' : undefined
            }
            placeholder="e.g. Aarav Sharma"
            className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400"
          />
          {touched.patientName && errors.patientName ? (
            <p id="patientName-error" className="mt-1 text-xs text-red-700">
              {errors.patientName}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="phone"
            className="block text-sm font-medium text-slate-700"
          >
            Contact phone <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            ref={phoneRef}
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            value={fields.phone}
            onChange={(e) => handleFieldChange('phone', e.target.value)}
            onBlur={() => handleFieldBlur('phone')}
            aria-invalid={Boolean(touched.phone && errors.phone)}
            aria-describedby={errors.phone ? 'phone-error' : 'phone-hint'}
            placeholder="+919876543210"
            className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400"
          />
          <p id="phone-hint" className="mt-1 text-xs text-slate-500">
            SMS notifications are logged to this number on assign and completion.
          </p>
          {touched.phone && errors.phone ? (
            <p id="phone-error" className="mt-1 text-xs text-red-700">
              {errors.phone}
            </p>
          ) : null}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">
              Quick Hyderabad pickup presets
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {HYDERABAD_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="pickupLat"
              className="block text-sm font-medium text-slate-700"
            >
              Pickup latitude{' '}
              <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              ref={latRef}
              id="pickupLat"
              name="pickupLat"
              type="text"
              inputMode="decimal"
              required
              value={fields.pickupLat}
              onChange={(e) => handleFieldChange('pickupLat', e.target.value)}
              onBlur={() => handleFieldBlur('pickupLat')}
              aria-invalid={Boolean(touched.pickupLat && errors.pickupLat)}
              aria-describedby={
                errors.pickupLat ? 'pickupLat-error' : undefined
              }
              className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
            {touched.pickupLat && errors.pickupLat ? (
              <p id="pickupLat-error" className="mt-1 text-xs text-red-700">
                {errors.pickupLat}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="pickupLng"
              className="block text-sm font-medium text-slate-700"
            >
              Pickup longitude{' '}
              <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              ref={lngRef}
              id="pickupLng"
              name="pickupLng"
              type="text"
              inputMode="decimal"
              required
              value={fields.pickupLng}
              onChange={(e) => handleFieldChange('pickupLng', e.target.value)}
              onBlur={() => handleFieldBlur('pickupLng')}
              aria-invalid={Boolean(touched.pickupLng && errors.pickupLng)}
              aria-describedby={
                errors.pickupLng ? 'pickupLng-error' : undefined
              }
              className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
            {touched.pickupLng && errors.pickupLng ? (
              <p id="pickupLng-error" className="mt-1 text-xs text-red-700">
                {errors.pickupLng}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label
            htmlFor="destinationHospital"
            className="block text-sm font-medium text-slate-700"
          >
            Destination hospital{' '}
            <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            ref={hospitalRef}
            id="destinationHospital"
            name="destinationHospital"
            type="text"
            required
            value={fields.destinationHospital}
            onChange={(e) =>
              handleFieldChange('destinationHospital', e.target.value)
            }
            onBlur={() => handleFieldBlur('destinationHospital')}
            aria-invalid={Boolean(
              touched.destinationHospital && errors.destinationHospital,
            )}
            aria-describedby={
              errors.destinationHospital
                ? 'destinationHospital-error'
                : undefined
            }
            placeholder="e.g. Apollo Hospital, Jubilee Hills"
            className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400"
          />
          {touched.destinationHospital && errors.destinationHospital ? (
            <p
              id="destinationHospital-error"
              className="mt-1 text-xs text-red-700"
            >
              {errors.destinationHospital}
            </p>
          ) : null}
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-slate-700">
            Priority <span className="text-red-600" aria-hidden="true">*</span>
          </legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {(
              [
                {
                  value: 'critical',
                  label: 'Critical',
                  accent:
                    'has-[:checked]:border-red-600 has-[:checked]:bg-red-50 has-[:checked]:text-red-900',
                },
                {
                  value: 'urgent',
                  label: 'Urgent',
                  accent:
                    'has-[:checked]:border-amber-600 has-[:checked]:bg-amber-50 has-[:checked]:text-amber-900',
                },
                {
                  value: 'normal',
                  label: 'Normal',
                  accent:
                    'has-[:checked]:border-slate-700 has-[:checked]:bg-slate-100 has-[:checked]:text-slate-900',
                },
              ] as const
            ).map((option) => {
              const inputId = `priority-${option.value}`;
              return (
                <div
                  key={option.value}
                  className={`flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 transition ${option.accent}`}
                >
                  <input
                    id={inputId}
                    name="priority"
                    type="radio"
                    value={option.value}
                    checked={fields.priority === option.value}
                    onChange={() =>
                      setFields((prev) => ({ ...prev, priority: option.value }))
                    }
                    className="h-4 w-4 accent-red-600"
                  />
                  <label htmlFor={inputId} className="cursor-pointer select-none">
                    {option.label}
                  </label>
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Critical requests automatically prioritize ALS ambulances.
          </p>
        </fieldset>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-11 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Creating Booking...' : 'Create Booking'}
        </button>
      </form>
    </section>
  );
}
