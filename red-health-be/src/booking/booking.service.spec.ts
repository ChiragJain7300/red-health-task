import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import {
  Ambulance,
  AmbulanceStatus,
  AmbulanceType,
} from '../ambulance/entities/ambulance.entity';
import {
  NotificationEvent,
  NotificationEventType,
} from '../notifications/notification-events';
import { NOTIFICATION_QUEUE } from '../notifications/notification-queue.port';
import { BookingService } from './booking.service';
import { BookingStatusHistory } from './entities/booking-status-history.entity';
import {
  Booking,
  BookingPriority,
  BookingStatus,
} from './entities/booking.entity';

interface MockLockQueryBuilder<T> {
  setLock: (mode: string) => MockLockQueryBuilder<T>;
  where: (
    clause: string,
    params: Record<string, unknown>,
  ) => MockLockQueryBuilder<T>;
  orderBy: (column: string, order: string) => MockLockQueryBuilder<T>;
  getOne: () => Promise<T | null>;
  getMany: () => Promise<T[]>;
}

function createMockLockQueryBuilder<T>(result: {
  one?: T | null;
  many?: T[];
}): MockLockQueryBuilder<T> {
  const qb: MockLockQueryBuilder<T> = {
    setLock: () => qb,
    where: () => qb,
    orderBy: () => qb,
    getOne: () => Promise.resolve(result.one ?? null),
    getMany: () => Promise.resolve(result.many ?? []),
  };
  return qb;
}

describe('BookingService', () => {
  let service: BookingService;
  let bookingRepo: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let dataSource: {
    transaction: jest.Mock;
  };
  let publishMock: jest.Mock<Promise<void>, [NotificationEvent]>;

  beforeEach(async () => {
    bookingRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn(),
    };
    publishMock = jest.fn<Promise<void>, [NotificationEvent]>(() =>
      Promise.resolve(),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingService,
        {
          provide: getRepositoryToken(Booking),
          useValue: bookingRepo,
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
        {
          provide: NOTIFICATION_QUEUE,
          useValue: {
            publish: publishMock,
            subscribe: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<BookingService>(BookingService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates booking in requested status and records initial history', async () => {
      const bookingTxRepo = {
        create: jest.fn((v: Partial<Booking>) => ({ id: 'b-1', ...v })),
        save: jest.fn((v: Booking) => Promise.resolve(v)),
      };
      const historyTxRepo = {
        create: jest.fn((v: Partial<BookingStatusHistory>) => ({
          id: 'h-1',
          ...v,
        })),
        save: jest.fn((v: BookingStatusHistory) => Promise.resolve(v)),
      };

      dataSource.transaction.mockImplementation(
        async (cb: (m: EntityManager) => Promise<Booking>) => {
          const manager = {
            getRepository: jest.fn((entity: unknown) => {
              if (entity === Booking) return bookingTxRepo;
              if (entity === BookingStatusHistory) return historyTxRepo;
              throw new Error('Unexpected entity');
            }),
          } as unknown as EntityManager;
          return cb(manager);
        },
      );

      const created = await service.create({
        patientName: 'Aarav',
        phone: '+919800000001',
        pickupLat: 17.4326,
        pickupLng: 78.4071,
        destinationHospital: 'Apollo',
        priority: BookingPriority.CRITICAL,
      });

      expect(created.status).toBe(BookingStatus.REQUESTED);
      expect(created.statusHistory).toHaveLength(1);
      expect(historyTxRepo.create).toHaveBeenCalledWith({
        bookingId: 'b-1',
        fromStatus: null,
        toStatus: BookingStatus.REQUESTED,
      });
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when booking does not exist', async () => {
      bookingRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('assign', () => {
    it('throws ConflictException when booking is not in requested state', async () => {
      const booking = Object.assign(new Booking(), {
        id: 'b-1',
        status: BookingStatus.ASSIGNED,
      });
      const bookingQb = createMockLockQueryBuilder({ one: booking });

      dataSource.transaction.mockImplementation(
        async (cb: (m: EntityManager) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn((entity: unknown) => {
              if (entity === Booking) {
                return { createQueryBuilder: () => bookingQb };
              }
              return {};
            }),
          } as unknown as EntityManager;
          return cb(manager);
        },
      );

      await expect(service.assign('b-1')).rejects.toThrow(ConflictException);
      expect(publishMock).not.toHaveBeenCalled();
    });

    it('throws ConflictException when no ambulances are available', async () => {
      const booking = Object.assign(new Booking(), {
        id: 'b-1',
        status: BookingStatus.REQUESTED,
        priority: BookingPriority.CRITICAL,
        pickupLat: 17.43,
        pickupLng: 78.41,
      });
      const bookingQb = createMockLockQueryBuilder({ one: booking });
      const ambulanceQb = createMockLockQueryBuilder<Ambulance>({ many: [] });

      dataSource.transaction.mockImplementation(
        async (cb: (m: EntityManager) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn((entity: unknown) => {
              if (entity === Booking) {
                return { createQueryBuilder: () => bookingQb };
              }
              if (entity === Ambulance) {
                return { createQueryBuilder: () => ambulanceQb };
              }
              return {};
            }),
          } as unknown as EntityManager;
          return cb(manager);
        },
      );

      await expect(service.assign('b-1')).rejects.toThrow(ConflictException);
      expect(publishMock).not.toHaveBeenCalled();
    });

    it('maps Postgres 23505 unique constraint violation to ConflictException', async () => {
      const uniqueError = new QueryFailedError('UPDATE bookings', [], {
        code: '23505',
      } as unknown as Error);
      dataSource.transaction.mockRejectedValue(uniqueError);

      await expect(service.assign('b-1')).rejects.toThrow(ConflictException);
      expect(publishMock).not.toHaveBeenCalled();
    });

    it('assigns ALS for critical booking and publishes event only after transaction commits', async () => {
      const callOrder: string[] = [];
      const booking = Object.assign(new Booking(), {
        id: 'b-1',
        patientName: 'Aarav',
        phone: '+919800000001',
        destinationHospital: 'Apollo',
        priority: BookingPriority.CRITICAL,
        status: BookingStatus.REQUESTED,
        pickupLat: 17.4327,
        pickupLng: 78.4072,
      });
      const alsAmbulance = Object.assign(new Ambulance(), {
        id: 'a-als',
        vehicleNumber: 'TS-09-EM-1003',
        type: AmbulanceType.ALS,
        latitude: 17.4486,
        longitude: 78.3908,
        status: AmbulanceStatus.AVAILABLE,
      });

      const bookingQb = createMockLockQueryBuilder({ one: booking });
      const ambulanceQb = createMockLockQueryBuilder({ many: [alsAmbulance] });
      const bookingSave = jest.fn((b: Booking) => Promise.resolve(b));
      const ambulanceSave = jest.fn((a: Ambulance) => Promise.resolve(a));
      const historyTxRepo = {
        create: jest.fn((v: Partial<BookingStatusHistory>) => v),
        save: jest.fn((v: BookingStatusHistory) => Promise.resolve(v)),
      };

      dataSource.transaction.mockImplementation(
        async (cb: (m: EntityManager) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn((entity: unknown) => {
              if (entity === Booking) {
                return {
                  createQueryBuilder: () => bookingQb,
                  save: bookingSave,
                };
              }
              if (entity === Ambulance) {
                return {
                  createQueryBuilder: () => ambulanceQb,
                  save: ambulanceSave,
                };
              }
              if (entity === BookingStatusHistory) {
                return historyTxRepo;
              }
              throw new Error('Unexpected entity');
            }),
          } as unknown as EntityManager;
          const result = await cb(manager);
          callOrder.push('tx-committed');
          return result;
        },
      );

      publishMock.mockImplementation(() => {
        callOrder.push('event-published');
        return Promise.resolve();
      });

      bookingRepo.findOne.mockResolvedValue({
        ...booking,
        status: BookingStatus.ASSIGNED,
        assignedAmbulanceId: 'a-als',
        assignedAmbulance: alsAmbulance,
      });

      const result = await service.assign('b-1');

      expect(result.status).toBe(BookingStatus.ASSIGNED);
      expect(alsAmbulance.status).toBe(AmbulanceStatus.BUSY);
      expect(callOrder).toEqual(['tx-committed', 'event-published']);
      expect(publishMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationEventType.BOOKING_ASSIGNED,
          bookingId: 'b-1',
          ambulanceVehicleNumber: 'TS-09-EM-1003',
        }),
      );
    });
  });

  describe('updateStatus', () => {
    it('releases ambulance and publishes completed event on to_hospital -> completed', async () => {
      const booking = Object.assign(new Booking(), {
        id: 'b-1',
        patientName: 'Aarav',
        phone: '+919800000001',
        destinationHospital: 'Apollo',
        status: BookingStatus.TO_HOSPITAL,
        assignedAmbulanceId: 'a-1',
      });
      const ambulance = Object.assign(new Ambulance(), {
        id: 'a-1',
        vehicleNumber: 'TS-09-EM-1001',
        status: AmbulanceStatus.BUSY,
      });

      const bookingQb = createMockLockQueryBuilder({ one: booking });
      const ambulanceQb = createMockLockQueryBuilder({ one: ambulance });
      const ambulanceSave = jest.fn((a: Ambulance) => Promise.resolve(a));

      dataSource.transaction.mockImplementation(
        async (cb: (m: EntityManager) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn((entity: unknown) => {
              if (entity === Booking) {
                return {
                  createQueryBuilder: () => bookingQb,
                  save: jest.fn((b: Booking) => Promise.resolve(b)),
                };
              }
              if (entity === Ambulance) {
                return {
                  createQueryBuilder: () => ambulanceQb,
                  save: ambulanceSave,
                };
              }
              if (entity === BookingStatusHistory) {
                return {
                  create: jest.fn((v: Partial<BookingStatusHistory>) => v),
                  save: jest.fn((v: BookingStatusHistory) =>
                    Promise.resolve(v),
                  ),
                };
              }
              throw new Error('Unexpected entity');
            }),
          } as unknown as EntityManager;
          return cb(manager);
        },
      );

      bookingRepo.findOne.mockResolvedValue({
        ...booking,
        status: BookingStatus.COMPLETED,
      });

      const updated = await service.updateStatus('b-1', {});

      expect(updated.status).toBe(BookingStatus.COMPLETED);
      expect(ambulance.status).toBe(AmbulanceStatus.AVAILABLE);
      expect(ambulanceSave).toHaveBeenCalledWith(ambulance);
      expect(publishMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationEventType.BOOKING_COMPLETED,
          bookingId: 'b-1',
          ambulanceVehicleNumber: 'TS-09-EM-1001',
        }),
      );
    });

    it('releases ambulance on cancellation without publishing completed event', async () => {
      const booking = Object.assign(new Booking(), {
        id: 'b-2',
        status: BookingStatus.ASSIGNED,
        assignedAmbulanceId: 'a-2',
      });
      const ambulance = Object.assign(new Ambulance(), {
        id: 'a-2',
        vehicleNumber: 'TS-09-EM-1002',
        status: AmbulanceStatus.BUSY,
      });

      const bookingQb = createMockLockQueryBuilder({ one: booking });
      const ambulanceQb = createMockLockQueryBuilder({ one: ambulance });

      dataSource.transaction.mockImplementation(
        async (cb: (m: EntityManager) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn((entity: unknown) => {
              if (entity === Booking) {
                return {
                  createQueryBuilder: () => bookingQb,
                  save: jest.fn((b: Booking) => Promise.resolve(b)),
                };
              }
              if (entity === Ambulance) {
                return {
                  createQueryBuilder: () => ambulanceQb,
                  save: jest.fn((a: Ambulance) => Promise.resolve(a)),
                };
              }
              if (entity === BookingStatusHistory) {
                return {
                  create: jest.fn((v: Partial<BookingStatusHistory>) => v),
                  save: jest.fn((v: BookingStatusHistory) =>
                    Promise.resolve(v),
                  ),
                };
              }
              throw new Error('Unexpected entity');
            }),
          } as unknown as EntityManager;
          return cb(manager);
        },
      );

      bookingRepo.findOne.mockResolvedValue({
        ...booking,
        status: BookingStatus.CANCELLED,
      });

      const updated = await service.updateStatus('b-2', {
        status: BookingStatus.CANCELLED,
      });

      expect(updated.status).toBe(BookingStatus.CANCELLED);
      expect(ambulance.status).toBe(AmbulanceStatus.AVAILABLE);
      expect(publishMock).not.toHaveBeenCalled();
    });
  });
});
