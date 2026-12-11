import { ConflictException } from '@nestjs/common';
import {
  Ambulance,
  AmbulanceStatus,
  AmbulanceType,
} from '../../ambulance/entities/ambulance.entity';
import { BookingPriority, BookingStatus } from '../entities/booking.enums';
import {
  calculateHaversineKm,
  estimateEtaMinutes,
  resolveNextBookingStatus,
  selectBestAmbulance,
  shouldReleaseAmbulanceOnStatus,
} from './dispatch-rules';

function makeAmbulance(
  overrides: Partial<Ambulance> & Pick<Ambulance, 'id' | 'vehicleNumber'>,
): Ambulance {
  const ambulance = new Ambulance();
  ambulance.id = overrides.id;
  ambulance.vehicleNumber = overrides.vehicleNumber;
  ambulance.type = overrides.type ?? AmbulanceType.BLS;
  ambulance.latitude = overrides.latitude ?? 17.4326;
  ambulance.longitude = overrides.longitude ?? 78.4071;
  ambulance.status = overrides.status ?? AmbulanceStatus.AVAILABLE;
  ambulance.createdAt = new Date();
  ambulance.updatedAt = new Date();
  return ambulance;
}

describe('dispatch-rules', () => {
  describe('resolveNextBookingStatus', () => {
    const validLinearPairs: Array<[BookingStatus, BookingStatus]> = [
      [BookingStatus.REQUESTED, BookingStatus.ASSIGNED],
      [BookingStatus.ASSIGNED, BookingStatus.EN_ROUTE],
      [BookingStatus.EN_ROUTE, BookingStatus.AT_PICKUP],
      [BookingStatus.AT_PICKUP, BookingStatus.TO_HOSPITAL],
      [BookingStatus.TO_HOSPITAL, BookingStatus.COMPLETED],
    ];

    it.each(validLinearPairs)(
      'advances %s -> %s when target is omitted or explicit',
      (current, expectedNext) => {
        expect(resolveNextBookingStatus(current)).toBe(expectedNext);
        expect(resolveNextBookingStatus(current, expectedNext)).toBe(
          expectedNext,
        );
      },
    );

    const cancellableStatuses: BookingStatus[] = [
      BookingStatus.REQUESTED,
      BookingStatus.ASSIGNED,
      BookingStatus.EN_ROUTE,
      BookingStatus.AT_PICKUP,
    ];

    it.each(cancellableStatuses)(
      'allows cancellation from %s',
      (currentStatus) => {
        expect(
          resolveNextBookingStatus(currentStatus, BookingStatus.CANCELLED),
        ).toBe(BookingStatus.CANCELLED);
      },
    );

    const nonCancellableStatuses: BookingStatus[] = [
      BookingStatus.TO_HOSPITAL,
      BookingStatus.COMPLETED,
      BookingStatus.CANCELLED,
    ];

    it.each(nonCancellableStatuses)(
      'rejects cancellation from %s with ConflictException (409)',
      (currentStatus) => {
        expect(() =>
          resolveNextBookingStatus(currentStatus, BookingStatus.CANCELLED),
        ).toThrow(ConflictException);
      },
    );

    const invalidSkipsAndBackwards: Array<[BookingStatus, BookingStatus]> = [
      [BookingStatus.REQUESTED, BookingStatus.EN_ROUTE],
      [BookingStatus.REQUESTED, BookingStatus.COMPLETED],
      [BookingStatus.ASSIGNED, BookingStatus.REQUESTED],
      [BookingStatus.ASSIGNED, BookingStatus.AT_PICKUP],
      [BookingStatus.ASSIGNED, BookingStatus.COMPLETED],
      [BookingStatus.EN_ROUTE, BookingStatus.ASSIGNED],
      [BookingStatus.EN_ROUTE, BookingStatus.TO_HOSPITAL],
      [BookingStatus.AT_PICKUP, BookingStatus.EN_ROUTE],
      [BookingStatus.AT_PICKUP, BookingStatus.COMPLETED],
      [BookingStatus.TO_HOSPITAL, BookingStatus.AT_PICKUP],
      [BookingStatus.COMPLETED, BookingStatus.TO_HOSPITAL],
      [BookingStatus.CANCELLED, BookingStatus.REQUESTED],
    ];

    it.each(invalidSkipsAndBackwards)(
      'rejects invalid transition %s -> %s with ConflictException (409)',
      (current, target) => {
        expect(() => resolveNextBookingStatus(current, target)).toThrow(
          ConflictException,
        );
      },
    );

    it('rejects advancing out of terminal statuses when target is omitted', () => {
      expect(() => resolveNextBookingStatus(BookingStatus.COMPLETED)).toThrow(
        ConflictException,
      );
      expect(() => resolveNextBookingStatus(BookingStatus.CANCELLED)).toThrow(
        ConflictException,
      );
    });
  });

  describe('shouldReleaseAmbulanceOnStatus', () => {
    it('returns true only for completed and cancelled', () => {
      expect(shouldReleaseAmbulanceOnStatus(BookingStatus.COMPLETED)).toBe(
        true,
      );
      expect(shouldReleaseAmbulanceOnStatus(BookingStatus.CANCELLED)).toBe(
        true,
      );
      expect(shouldReleaseAmbulanceOnStatus(BookingStatus.REQUESTED)).toBe(
        false,
      );
      expect(shouldReleaseAmbulanceOnStatus(BookingStatus.ASSIGNED)).toBe(
        false,
      );
      expect(shouldReleaseAmbulanceOnStatus(BookingStatus.EN_ROUTE)).toBe(
        false,
      );
      expect(shouldReleaseAmbulanceOnStatus(BookingStatus.AT_PICKUP)).toBe(
        false,
      );
      expect(shouldReleaseAmbulanceOnStatus(BookingStatus.TO_HOSPITAL)).toBe(
        false,
      );
    });
  });

  describe('calculateHaversineKm & estimateEtaMinutes', () => {
    it('returns 0 for identical coordinates', () => {
      expect(
        calculateHaversineKm(17.4326, 78.4071, 17.4326, 78.4071),
      ).toBeCloseTo(0, 6);
    });

    it('computes realistic distance between Banjara Hills and Madhapur', () => {
      const distance = calculateHaversineKm(17.4156, 78.4347, 17.4486, 78.3908);
      expect(distance).toBeGreaterThan(5);
      expect(distance).toBeLessThan(7);
    });

    it('computes minimum 1 minute ETA and scales with distance', () => {
      expect(estimateEtaMinutes(0.1)).toBe(1);
      expect(estimateEtaMinutes(15, 30)).toBe(30);
    });
  });

  describe('selectBestAmbulance', () => {
    const pickupLat = 17.4327;
    const pickupLng = 78.4072; // right beside Jubilee Hills

    it('returns null when no ambulances are available', () => {
      const busyOnly = [
        makeAmbulance({
          id: '1',
          vehicleNumber: 'TS-09-EM-1001',
          type: AmbulanceType.ALS,
          status: AmbulanceStatus.BUSY,
        }),
      ];

      expect(
        selectBestAmbulance(
          busyOnly,
          BookingPriority.CRITICAL,
          pickupLat,
          pickupLng,
        ),
      ).toBeNull();
      expect(
        selectBestAmbulance([], BookingPriority.NORMAL, pickupLat, pickupLng),
      ).toBeNull();
    });

    it('selects nearest available ambulance for normal and urgent bookings regardless of type', () => {
      const farAls = makeAmbulance({
        id: '1',
        vehicleNumber: 'TS-09-EM-1001',
        type: AmbulanceType.ALS,
        latitude: 17.3457,
        longitude: 78.5522, // LB Nagar (far)
      });
      const nearBls = makeAmbulance({
        id: '2',
        vehicleNumber: 'TS-09-EM-1002',
        type: AmbulanceType.BLS,
        latitude: 17.4326,
        longitude: 78.4071, // Jubilee Hills (very close)
      });
      const closestBusy = makeAmbulance({
        id: '3',
        vehicleNumber: 'TS-09-EM-1000',
        type: AmbulanceType.BLS,
        latitude: pickupLat,
        longitude: pickupLng,
        status: AmbulanceStatus.BUSY,
      });

      const normalResult = selectBestAmbulance(
        [farAls, nearBls, closestBusy],
        BookingPriority.NORMAL,
        pickupLat,
        pickupLng,
      );
      expect(normalResult?.ambulance.id).toBe('2');

      const urgentResult = selectBestAmbulance(
        [farAls, nearBls, closestBusy],
        BookingPriority.URGENT,
        pickupLat,
        pickupLng,
      );
      expect(urgentResult?.ambulance.id).toBe('2');
    });

    it('prefers nearest available ALS for critical bookings even when a BLS is closer', () => {
      const closeBls = makeAmbulance({
        id: '1',
        vehicleNumber: 'TS-09-EM-1002',
        type: AmbulanceType.BLS,
        latitude: 17.4326,
        longitude: 78.4071, // ~0.01 km away
      });
      const mediumAls = makeAmbulance({
        id: '2',
        vehicleNumber: 'TS-09-EM-1003',
        type: AmbulanceType.ALS,
        latitude: 17.4486,
        longitude: 78.3908, // ~2.5 km away
      });
      const farAls = makeAmbulance({
        id: '3',
        vehicleNumber: 'TS-09-EM-1011',
        type: AmbulanceType.ALS,
        latitude: 17.3457,
        longitude: 78.5522,
      });
      const closerBusyAls = makeAmbulance({
        id: '4',
        vehicleNumber: 'TS-09-EM-1001',
        type: AmbulanceType.ALS,
        latitude: pickupLat,
        longitude: pickupLng,
        status: AmbulanceStatus.BUSY,
      });

      const result = selectBestAmbulance(
        [closeBls, farAls, mediumAls, closerBusyAls],
        BookingPriority.CRITICAL,
        pickupLat,
        pickupLng,
      );

      expect(result?.ambulance.id).toBe('2');
      expect(result?.ambulance.type).toBe(AmbulanceType.ALS);
      expect(result?.etaMinutes).toBeGreaterThanOrEqual(1);
    });

    it('falls back to nearest available BLS for critical bookings when zero ALS ambulances are free', () => {
      const busyAls = makeAmbulance({
        id: '1',
        vehicleNumber: 'TS-09-EM-1001',
        type: AmbulanceType.ALS,
        latitude: pickupLat,
        longitude: pickupLng,
        status: AmbulanceStatus.BUSY,
      });
      const nearBls = makeAmbulance({
        id: '2',
        vehicleNumber: 'TS-09-EM-1002',
        type: AmbulanceType.BLS,
        latitude: 17.4326,
        longitude: 78.4071,
      });
      const farBls = makeAmbulance({
        id: '3',
        vehicleNumber: 'TS-09-EM-1010',
        type: AmbulanceType.BLS,
        latitude: 17.3984,
        longitude: 78.5583,
      });

      const result = selectBestAmbulance(
        [busyAls, farBls, nearBls],
        BookingPriority.CRITICAL,
        pickupLat,
        pickupLng,
      );

      expect(result?.ambulance.id).toBe('2');
      expect(result?.ambulance.type).toBe(AmbulanceType.BLS);
    });

    it('breaks identical-distance ties deterministically by vehicleNumber', () => {
      const b = makeAmbulance({
        id: 'b',
        vehicleNumber: 'TS-09-EM-1009',
        latitude: pickupLat,
        longitude: pickupLng,
      });
      const a = makeAmbulance({
        id: 'a',
        vehicleNumber: 'TS-09-EM-1001',
        latitude: pickupLat,
        longitude: pickupLng,
      });

      const result = selectBestAmbulance(
        [b, a],
        BookingPriority.NORMAL,
        pickupLat,
        pickupLng,
      );

      expect(result?.ambulance.vehicleNumber).toBe('TS-09-EM-1001');
    });
  });
});
