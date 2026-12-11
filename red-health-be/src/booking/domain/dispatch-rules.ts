import { ConflictException } from '@nestjs/common';
import {
  Ambulance,
  AmbulanceStatus,
  AmbulanceType,
} from '../../ambulance/entities/ambulance.entity';
import { BookingPriority, BookingStatus } from '../entities/booking.enums';

const EARTH_RADIUS_KM = 6371;
const DEFAULT_CITY_SPEED_KMH = 30;

export const ALLOWED_NEXT_STATUS: Readonly<
  Partial<Record<BookingStatus, BookingStatus>>
> = {
  [BookingStatus.REQUESTED]: BookingStatus.ASSIGNED,
  [BookingStatus.ASSIGNED]: BookingStatus.EN_ROUTE,
  [BookingStatus.EN_ROUTE]: BookingStatus.AT_PICKUP,
  [BookingStatus.AT_PICKUP]: BookingStatus.TO_HOSPITAL,
  [BookingStatus.TO_HOSPITAL]: BookingStatus.COMPLETED,
};

export const CANCELLABLE_STATUSES: ReadonlySet<BookingStatus> = new Set([
  BookingStatus.REQUESTED,
  BookingStatus.ASSIGNED,
  BookingStatus.EN_ROUTE,
  BookingStatus.AT_PICKUP,
]);

export function resolveNextBookingStatus(
  currentStatus: BookingStatus,
  requestedStatus?: BookingStatus,
): BookingStatus {
  if (requestedStatus === BookingStatus.CANCELLED) {
    if (!CANCELLABLE_STATUSES.has(currentStatus)) {
      throw new ConflictException(
        `Cannot cancel booking from status "${currentStatus}"`,
      );
    }
    return BookingStatus.CANCELLED;
  }

  const nextLinearStatus = ALLOWED_NEXT_STATUS[currentStatus];
  if (!nextLinearStatus) {
    throw new ConflictException(
      `Booking in terminal status "${currentStatus}" cannot transition`,
    );
  }

  if (requestedStatus !== undefined && requestedStatus !== nextLinearStatus) {
    throw new ConflictException(
      `Invalid status transition from "${currentStatus}" to "${requestedStatus}". Expected "${nextLinearStatus}"${CANCELLABLE_STATUSES.has(currentStatus) ? ' or "cancelled"' : ''}`,
    );
  }

  return nextLinearStatus;
}

export function shouldReleaseAmbulanceOnStatus(status: BookingStatus): boolean {
  return (
    status === BookingStatus.COMPLETED || status === BookingStatus.CANCELLED
  );
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function estimateEtaMinutes(
  distanceKm: number,
  averageSpeedKmh = DEFAULT_CITY_SPEED_KMH,
): number {
  if (averageSpeedKmh <= 0) {
    return 1;
  }
  return Math.max(1, Math.round((distanceKm / averageSpeedKmh) * 60));
}

export interface AmbulanceSelectionResult {
  ambulance: Ambulance;
  distanceKm: number;
  etaMinutes: number;
}

function pickNearest(
  candidates: readonly Ambulance[],
  pickupLat: number,
  pickupLng: number,
): AmbulanceSelectionResult | null {
  if (candidates.length === 0) {
    return null;
  }

  let bestAmbulance = candidates[0];
  let bestDistance = calculateHaversineKm(
    bestAmbulance.latitude,
    bestAmbulance.longitude,
    pickupLat,
    pickupLng,
  );

  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const distance = calculateHaversineKm(
      candidate.latitude,
      candidate.longitude,
      pickupLat,
      pickupLng,
    );

    const isCloser = distance < bestDistance;
    const isTieBetter =
      distance === bestDistance &&
      candidate.vehicleNumber.localeCompare(bestAmbulance.vehicleNumber) < 0;

    if (isCloser || isTieBetter) {
      bestAmbulance = candidate;
      bestDistance = distance;
    }
  }

  return {
    ambulance: bestAmbulance,
    distanceKm: bestDistance,
    etaMinutes: estimateEtaMinutes(bestDistance),
  };
}

export function selectBestAmbulance(
  ambulances: readonly Ambulance[],
  priority: BookingPriority,
  pickupLat: number,
  pickupLng: number,
): AmbulanceSelectionResult | null {
  const available = ambulances.filter(
    (ambulance) => ambulance.status === AmbulanceStatus.AVAILABLE,
  );

  if (available.length === 0) {
    return null;
  }

  if (priority === BookingPriority.CRITICAL) {
    const availableAls = available.filter(
      (ambulance) => ambulance.type === AmbulanceType.ALS,
    );
    if (availableAls.length > 0) {
      return pickNearest(availableAls, pickupLat, pickupLng);
    }
  }

  return pickNearest(available, pickupLat, pickupLng);
}
