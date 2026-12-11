import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  Ambulance,
  AmbulanceStatus,
  AmbulanceType,
} from '../src/ambulance/entities/ambulance.entity';
import { AppModule } from '../src/app.module';
import {
  BookingPriority,
  BookingStatus,
} from '../src/booking/entities/booking.enums';
import { seedHyderabadAmbulances } from '../src/database/seeds/hyderabad-ambulances.seed';

interface AmbulanceDto {
  id: string;
  vehicleNumber: string;
  type: AmbulanceType;
  latitude: number;
  longitude: number;
  status: AmbulanceStatus;
}

interface BookingStatusHistoryDto {
  id: string;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  changedAt: string;
}

interface BookingDto {
  id: string;
  patientName: string;
  phone: string;
  priority: BookingPriority;
  status: BookingStatus;
  assignedAmbulanceId: string | null;
  assignedAmbulance: AmbulanceDto | null;
  etaMinutes: number | null;
  statusHistory?: BookingStatusHistoryDto[];
}

interface PaginatedBookingsDto {
  data: BookingDto[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

describe('RapidDispatch API & Concurrent Dispatch (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    dataSource = app.get(DataSource);
    await seedHyderabadAmbulances(dataSource);
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM bookings');
    await dataSource
      .getRepository(Ambulance)
      .createQueryBuilder()
      .update(Ambulance)
      .set({ status: AmbulanceStatus.AVAILABLE })
      .execute();
  });

  afterAll(async () => {
    if (dataSource && dataSource.isInitialized) {
      await dataSource.query('DELETE FROM bookings');
      await dataSource
        .getRepository(Ambulance)
        .createQueryBuilder()
        .update(Ambulance)
        .set({ status: AmbulanceStatus.AVAILABLE })
        .execute();
    }
    if (app) {
      await app.close();
    }
  });

  it('validates booking input and lists seeded Hyderabad ambulances', async () => {
    const ambRes = await request(app.getHttpServer())
      .get('/ambulances')
      .expect(200);
    const ambulances = ambRes.body as AmbulanceDto[];
    expect(ambulances.length).toBeGreaterThanOrEqual(12);

    await request(app.getHttpServer())
      .post('/bookings')
      .send({
        patientName: 'Invalid Lat',
        phone: '+919800000001',
        pickupLat: null,
        pickupLng: 78.4,
        destinationHospital: 'Apollo',
        priority: BookingPriority.NORMAL,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/bookings')
      .send({
        patientName: 'Extra Field',
        phone: '+919800000001',
        pickupLat: 17.4,
        pickupLng: 78.4,
        destinationHospital: 'Apollo',
        priority: BookingPriority.NORMAL,
        status: BookingStatus.COMPLETED,
      })
      .expect(400);
  });

  it('orders critical bookings first, filters, paginates, and serves booking details', async () => {
    await request(app.getHttpServer())
      .post('/bookings')
      .send({
        patientName: 'Normal Patient',
        phone: '+919800000001',
        pickupLat: 17.42,
        pickupLng: 78.44,
        destinationHospital: 'Care',
        priority: BookingPriority.NORMAL,
      })
      .expect(201);

    const criticalRes = await request(app.getHttpServer())
      .post('/bookings')
      .send({
        patientName: 'Critical Patient',
        phone: '+919800000002',
        pickupLat: 17.43,
        pickupLng: 78.41,
        destinationHospital: 'Apollo',
        priority: BookingPriority.CRITICAL,
      })
      .expect(201);
    const criticalBooking = criticalRes.body as BookingDto;

    const listRes = await request(app.getHttpServer())
      .get('/bookings?page=1&limit=10')
      .expect(200);
    const listed = listRes.body as PaginatedBookingsDto;
    expect(listed.meta).toEqual({
      total: 2,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    expect(listed.data.map((b) => b.priority)).toEqual([
      BookingPriority.CRITICAL,
      BookingPriority.NORMAL,
    ]);

    const detailRes = await request(app.getHttpServer())
      .get(`/bookings/${criticalBooking.id}`)
      .expect(200);
    const detail = detailRes.body as BookingDto;
    expect(detail.statusHistory).toHaveLength(1);
    expect(detail.statusHistory?.[0]?.toStatus).toBe(BookingStatus.REQUESTED);

    await request(app.getHttpServer()).get('/bookings/bad-uuid').expect(400);
    await request(app.getHttpServer())
      .get('/bookings/00000000-0000-0000-0000-000000000000')
      .expect(404);
  });

  it('assigns ALS for critical bookings, falls back to BLS if no ALS free, and enforces status rules + SMS logs', async () => {
    const logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    try {
      // Near Jubilee Hills BLS (17.4326, 78.4071): critical should still choose ALS
      const critRes = await request(app.getHttpServer())
        .post('/bookings')
        .send({
          patientName: 'Ananya Rao',
          phone: '+919876543210',
          pickupLat: 17.4327,
          pickupLng: 78.4072,
          destinationHospital: 'Apollo Jubilee',
          priority: BookingPriority.CRITICAL,
        })
        .expect(201);
      const critId = (critRes.body as BookingDto).id;

      const assignRes = await request(app.getHttpServer())
        .post(`/bookings/${critId}/assign`)
        .expect(200);
      const assigned = assignRes.body as BookingDto;
      expect(assigned.status).toBe(BookingStatus.ASSIGNED);
      expect(assigned.assignedAmbulance?.type).toBe(AmbulanceType.ALS);
      expect(assigned.assignedAmbulance?.status).toBe(AmbulanceStatus.BUSY);
      expect(assigned.etaMinutes).toBeGreaterThanOrEqual(1);

      // Invalid skip -> 409
      await request(app.getHttpServer())
        .patch(`/bookings/${critId}/status`)
        .send({ status: BookingStatus.COMPLETED })
        .expect(409);

      // Linear progression to to_hospital
      await request(app.getHttpServer())
        .patch(`/bookings/${critId}/status`)
        .send({})
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/bookings/${critId}/status`)
        .send({ status: BookingStatus.AT_PICKUP })
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/bookings/${critId}/status`)
        .send({ status: BookingStatus.TO_HOSPITAL })
        .expect(200);

      // Cancel rejected at to_hospital -> 409
      await request(app.getHttpServer())
        .patch(`/bookings/${critId}/status`)
        .send({ status: BookingStatus.CANCELLED })
        .expect(409);

      // Complete -> releases ambulance
      const completedRes = await request(app.getHttpServer())
        .patch(`/bookings/${critId}/status`)
        .send({ status: BookingStatus.COMPLETED })
        .expect(200);
      const completed = completedRes.body as BookingDto;
      expect(completed.status).toBe(BookingStatus.COMPLETED);
      expect(completed.assignedAmbulance?.status).toBe(
        AmbulanceStatus.AVAILABLE,
      );
      expect(completed.statusHistory).toHaveLength(6);

      const summaryRes = await request(app.getHttpServer())
        .get('/bookings/summary')
        .expect(200);
      const summary = summaryRes.body as {
        totalToday: number;
        countsByStatus: Record<BookingStatus, number>;
        averageMinutesToPickup: number | null;
      };
      expect(summary.totalToday).toBe(1);
      expect(summary.countsByStatus[BookingStatus.COMPLETED]).toBe(1);
      expect(summary.averageMinutesToPickup).toBeGreaterThanOrEqual(0);

      // Allow async in-memory queue to flush
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));

      const smsLogs = logSpy.mock.calls
        .map((call) => String(call[0]))
        .filter((msg) => msg.includes('[SMS -> +919876543210]'));
      expect(smsLogs).toHaveLength(2);

      // Fallback test: mark all ALS busy -> critical booking gets BLS
      await dataSource
        .getRepository(Ambulance)
        .createQueryBuilder()
        .update(Ambulance)
        .set({ status: AmbulanceStatus.BUSY })
        .where('type = :type', { type: AmbulanceType.ALS })
        .execute();

      const fallbackBookingRes = await request(app.getHttpServer())
        .post('/bookings')
        .send({
          patientName: 'Fallback Critical',
          phone: '+919800000055',
          pickupLat: 17.4327,
          pickupLng: 78.4072,
          destinationHospital: 'KIMS',
          priority: BookingPriority.CRITICAL,
        })
        .expect(201);
      const fallbackId = (fallbackBookingRes.body as BookingDto).id;

      const fallbackAssignRes = await request(app.getHttpServer())
        .post(`/bookings/${fallbackId}/assign`)
        .expect(200);
      expect(
        (fallbackAssignRes.body as BookingDto).assignedAmbulance?.type,
      ).toBe(AmbulanceType.BLS);
    } finally {
      logSpy.mockRestore();
    }
  });

  it('prevents double-assignment when two dispatchers assign the same booking concurrently', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/bookings')
      .send({
        patientName: 'Race Same Booking',
        phone: '+919800000101',
        pickupLat: 17.4327,
        pickupLng: 78.4072,
        destinationHospital: 'Apollo',
        priority: BookingPriority.CRITICAL,
      })
      .expect(201);
    const bookingId = (createRes.body as BookingDto).id;

    const [r1, r2] = await Promise.all([
      request(app.getHttpServer()).post(`/bookings/${bookingId}/assign`),
      request(app.getHttpServer()).post(`/bookings/${bookingId}/assign`),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const busyCount = await dataSource.getRepository(Ambulance).count({
      where: { status: AmbulanceStatus.BUSY },
    });
    expect(busyCount).toBe(1);
  });

  it('prevents two concurrent bookings from being assigned the same single available ambulance', async () => {
    const allAmbulances = await dataSource.getRepository(Ambulance).find({
      order: { vehicleNumber: 'ASC' },
    });
    const [singleFree, ...others] = allAmbulances;

    await dataSource
      .getRepository(Ambulance)
      .createQueryBuilder()
      .update(Ambulance)
      .set({ status: AmbulanceStatus.BUSY })
      .where('id != :freeId', { freeId: singleFree.id })
      .execute();

    expect(others.length).toBeGreaterThanOrEqual(11);

    const [b1Res, b2Res] = await Promise.all([
      request(app.getHttpServer())
        .post('/bookings')
        .send({
          patientName: 'Dispatcher A Patient',
          phone: '+919800000201',
          pickupLat: 17.4327,
          pickupLng: 78.4072,
          destinationHospital: 'Apollo',
          priority: BookingPriority.URGENT,
        })
        .expect(201),
      request(app.getHttpServer())
        .post('/bookings')
        .send({
          patientName: 'Dispatcher B Patient',
          phone: '+919800000202',
          pickupLat: 17.4328,
          pickupLng: 78.4073,
          destinationHospital: 'Yashoda',
          priority: BookingPriority.URGENT,
        })
        .expect(201),
    ]);

    const b1Id = (b1Res.body as BookingDto).id;
    const b2Id = (b2Res.body as BookingDto).id;

    const [a1, a2] = await Promise.all([
      request(app.getHttpServer()).post(`/bookings/${b1Id}/assign`),
      request(app.getHttpServer()).post(`/bookings/${b2Id}/assign`),
    ]);

    const statuses = [a1.status, a2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const assignedBookings = await dataSource
      .createQueryBuilder()
      .select('booking.id', 'id')
      .from('bookings', 'booking')
      .where('booking.assigned_ambulance_id = :ambId', {
        ambId: singleFree.id,
      })
      .getRawMany();

    expect(assignedBookings).toHaveLength(1);
  });

  it('assigns distinct ambulances when two bookings are dispatched concurrently with 2 ambulances free', async () => {
    const allAmbulances = await dataSource.getRepository(Ambulance).find({
      order: { vehicleNumber: 'ASC' },
    });
    const freeIds = [allAmbulances[0].id, allAmbulances[1].id];

    await dataSource
      .getRepository(Ambulance)
      .createQueryBuilder()
      .update(Ambulance)
      .set({ status: AmbulanceStatus.BUSY })
      .where('id NOT IN (:...freeIds)', { freeIds })
      .execute();

    const [b1Res, b2Res] = await Promise.all([
      request(app.getHttpServer())
        .post('/bookings')
        .send({
          patientName: 'Concurrent 1',
          phone: '+919800000301',
          pickupLat: 17.4327,
          pickupLng: 78.4072,
          destinationHospital: 'Apollo',
          priority: BookingPriority.NORMAL,
        })
        .expect(201),
      request(app.getHttpServer())
        .post('/bookings')
        .send({
          patientName: 'Concurrent 2',
          phone: '+919800000302',
          pickupLat: 17.4486,
          pickupLng: 78.3908,
          destinationHospital: 'KIMS',
          priority: BookingPriority.NORMAL,
        })
        .expect(201),
    ]);

    const [a1, a2] = await Promise.all([
      request(app.getHttpServer()).post(
        `/bookings/${(b1Res.body as BookingDto).id}/assign`,
      ),
      request(app.getHttpServer()).post(
        `/bookings/${(b2Res.body as BookingDto).id}/assign`,
      ),
    ]);

    expect(a1.status).toBe(200);
    expect(a2.status).toBe(200);

    const assigned1 = (a1.body as BookingDto).assignedAmbulanceId;
    const assigned2 = (a2.body as BookingDto).assignedAmbulanceId;
    expect(assigned1).toBeTruthy();
    expect(assigned2).toBeTruthy();
    expect(assigned1).not.toBe(assigned2);
  });
});
