import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import {
  Ambulance,
  AmbulanceStatus,
} from '../ambulance/entities/ambulance.entity';
import {
  BookingAssignedEvent,
  BookingCompletedEvent,
  NotificationEvent,
  NotificationEventType,
} from '../notifications/notification-events';
import {
  NOTIFICATION_QUEUE,
  type NotificationQueue,
} from '../notifications/notification-queue.port';
import {
  resolveNextBookingStatus,
  selectBestAmbulance,
  shouldReleaseAmbulanceOnStatus,
} from './domain/dispatch-rules';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';
import { BookingStatusHistory } from './entities/booking-status-history.entity';
import { Booking, BookingStatus } from './entities/booking.entity';

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedBookingsResponse {
  data: Booking[];
  meta: PaginationMeta;
}

export interface DailyBookingSummary {
  date: string;
  totalToday: number;
  countsByStatus: Record<BookingStatus, number>;
  averageMinutesToPickup: number | null;
}

function isUniqueConstraintViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const driverError = error.driverError as { code?: string } | undefined;
  return driverError?.code === '23505';
}

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    private readonly dataSource: DataSource,
    @Inject(NOTIFICATION_QUEUE)
    private readonly notificationQueue: NotificationQueue,
  ) {}

  async create(createBookingDto: CreateBookingDto): Promise<Booking> {
    return this.dataSource.transaction(async (manager) => {
      const bookingRepo = manager.getRepository(Booking);
      const historyRepo = manager.getRepository(BookingStatusHistory);

      const booking = bookingRepo.create({
        patientName: createBookingDto.patientName,
        phone: createBookingDto.phone,
        pickupLat: createBookingDto.pickupLat,
        pickupLng: createBookingDto.pickupLng,
        destinationHospital: createBookingDto.destinationHospital,
        priority: createBookingDto.priority,
        status: BookingStatus.REQUESTED,
      });

      const savedBooking = await bookingRepo.save(booking);

      const initialHistory = historyRepo.create({
        bookingId: savedBooking.id,
        fromStatus: null,
        toStatus: BookingStatus.REQUESTED,
      });
      const savedHistory = await historyRepo.save(initialHistory);

      savedBooking.statusHistory = [savedHistory];
      return savedBooking;
    });
  }

  async findAll(
    query: ListBookingsQueryDto,
  ): Promise<PaginatedBookingsResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.assignedAmbulance', 'assignedAmbulance');

    if (query.status !== undefined) {
      qb.andWhere('booking.status = :status', { status: query.status });
    }

    if (query.priority !== undefined) {
      qb.andWhere('booking.priority = :priority', { priority: query.priority });
    }

    qb.addSelect(
      `CASE booking.priority
        WHEN 'critical' THEN 1
        WHEN 'urgent' THEN 2
        ELSE 3
      END`,
      'priority_rank',
    )
      .orderBy('priority_rank', 'ASC')
      .addOrderBy('booking.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getDailySummary(): Promise<DailyBookingSummary> {
    const now = new Date();
    const startOfDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );

    const statusRows = await this.bookingRepo
      .createQueryBuilder('booking')
      .select('booking.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('booking.createdAt >= :startOfDay', { startOfDay })
      .groupBy('booking.status')
      .getRawMany<{ status: BookingStatus; count: string }>();

    const countsByStatus: Record<BookingStatus, number> = {
      [BookingStatus.REQUESTED]: 0,
      [BookingStatus.ASSIGNED]: 0,
      [BookingStatus.EN_ROUTE]: 0,
      [BookingStatus.AT_PICKUP]: 0,
      [BookingStatus.TO_HOSPITAL]: 0,
      [BookingStatus.COMPLETED]: 0,
      [BookingStatus.CANCELLED]: 0,
    };

    let totalToday = 0;
    for (const row of statusRows) {
      const parsedCount = parseInt(row.count, 10);
      if (!Number.isNaN(parsedCount)) {
        countsByStatus[row.status] = parsedCount;
        totalToday += parsedCount;
      }
    }

    const avgRow = await this.dataSource
      .createQueryBuilder()
      .select(
        'AVG(EXTRACT(EPOCH FROM (pickup_h.changed_at - req_h.changed_at)) / 60.0)',
        'avgMinutes',
      )
      .from('bookings', 'b')
      .innerJoin(
        'booking_status_history',
        'req_h',
        'req_h.booking_id = b.id AND req_h.to_status = :reqStatus',
        { reqStatus: BookingStatus.REQUESTED },
      )
      .innerJoin(
        'booking_status_history',
        'pickup_h',
        'pickup_h.booking_id = b.id AND pickup_h.to_status = :pickupStatus',
        { pickupStatus: BookingStatus.AT_PICKUP },
      )
      .where('b.created_at >= :startOfDay', { startOfDay })
      .getRawOne<{ avgMinutes: string | null }>();

    const rawAvg = avgRow?.avgMinutes;
    const averageMinutesToPickup =
      rawAvg !== null && rawAvg !== undefined
        ? Math.round(Number(rawAvg) * 10) / 10
        : null;

    return {
      date: startOfDay.toISOString().slice(0, 10),
      totalToday,
      countsByStatus,
      averageMinutesToPickup,
    };
  }

  async findOne(id: string): Promise<Booking> {
    const booking = await this.bookingRepo.findOne({
      where: { id },
      relations: {
        assignedAmbulance: true,
        statusHistory: true,
      },
      order: {
        statusHistory: {
          changedAt: 'ASC',
        },
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with id "${id}" not found`);
    }

    return booking;
  }

  async assign(id: string): Promise<Booking> {
    let assignedEvent: BookingAssignedEvent | null = null;

    try {
      assignedEvent = await this.dataSource.transaction(async (manager) => {
        const bookingRepo = manager.getRepository(Booking);
        const ambulanceRepo = manager.getRepository(Ambulance);
        const historyRepo = manager.getRepository(BookingStatusHistory);

        const booking = await bookingRepo
          .createQueryBuilder('booking')
          .setLock('pessimistic_write')
          .where('booking.id = :id', { id })
          .getOne();

        if (!booking) {
          throw new NotFoundException(`Booking with id "${id}" not found`);
        }

        if (booking.status !== BookingStatus.REQUESTED) {
          throw new ConflictException(
            `Booking is currently "${booking.status}" and cannot be assigned`,
          );
        }

        const availableAmbulances = await ambulanceRepo
          .createQueryBuilder('ambulance')
          .setLock('pessimistic_write')
          .where('ambulance.status = :status', {
            status: AmbulanceStatus.AVAILABLE,
          })
          .orderBy('ambulance.id', 'ASC')
          .getMany();

        const selection = selectBestAmbulance(
          availableAmbulances,
          booking.priority,
          booking.pickupLat,
          booking.pickupLng,
        );

        if (!selection) {
          throw new ConflictException('No available ambulances at the moment');
        }

        selection.ambulance.status = AmbulanceStatus.BUSY;
        await ambulanceRepo.save(selection.ambulance);

        booking.status = BookingStatus.ASSIGNED;
        booking.assignedAmbulanceId = selection.ambulance.id;
        booking.etaMinutes = selection.etaMinutes;
        await bookingRepo.save(booking);

        const historyEntry = historyRepo.create({
          bookingId: booking.id,
          fromStatus: BookingStatus.REQUESTED,
          toStatus: BookingStatus.ASSIGNED,
        });
        await historyRepo.save(historyEntry);

        return {
          type: NotificationEventType.BOOKING_ASSIGNED,
          bookingId: booking.id,
          patientName: booking.patientName,
          phone: booking.phone,
          priority: booking.priority,
          destinationHospital: booking.destinationHospital,
          ambulanceVehicleNumber: selection.ambulance.vehicleNumber,
          ambulanceType: selection.ambulance.type,
          etaMinutes: booking.etaMinutes,
          occurredAt: new Date().toISOString(),
        };
      });
    } catch (error: unknown) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(
          'Ambulance was concurrently assigned to another booking',
        );
      }
      throw error;
    }

    await this.publishNotificationSafely(assignedEvent);
    return this.findOne(id);
  }

  async updateStatus(
    id: string,
    updateBookingStatusDto: UpdateBookingStatusDto,
  ): Promise<Booking> {
    const completedEvent: BookingCompletedEvent | null =
      await this.dataSource.transaction(async (manager) => {
        const bookingRepo = manager.getRepository(Booking);
        const ambulanceRepo = manager.getRepository(Ambulance);
        const historyRepo = manager.getRepository(BookingStatusHistory);

        const booking = await bookingRepo
          .createQueryBuilder('booking')
          .setLock('pessimistic_write')
          .where('booking.id = :id', { id })
          .getOne();

        if (!booking) {
          throw new NotFoundException(`Booking with id "${id}" not found`);
        }

        const previousStatus = booking.status;
        const nextStatus = resolveNextBookingStatus(
          previousStatus,
          updateBookingStatusDto.status,
        );

        booking.status = nextStatus;
        await bookingRepo.save(booking);

        const historyEntry = historyRepo.create({
          bookingId: booking.id,
          fromStatus: previousStatus,
          toStatus: nextStatus,
        });
        await historyRepo.save(historyEntry);

        let ambulanceVehicleNumber: string | null = null;

        if (
          shouldReleaseAmbulanceOnStatus(nextStatus) &&
          booking.assignedAmbulanceId !== null
        ) {
          const ambulance = await ambulanceRepo
            .createQueryBuilder('ambulance')
            .setLock('pessimistic_write')
            .where('ambulance.id = :ambulanceId', {
              ambulanceId: booking.assignedAmbulanceId,
            })
            .getOne();

          if (ambulance) {
            ambulanceVehicleNumber = ambulance.vehicleNumber;
            ambulance.status = AmbulanceStatus.AVAILABLE;
            await ambulanceRepo.save(ambulance);
          }
        }

        if (nextStatus === BookingStatus.COMPLETED) {
          return {
            type: NotificationEventType.BOOKING_COMPLETED,
            bookingId: booking.id,
            patientName: booking.patientName,
            phone: booking.phone,
            destinationHospital: booking.destinationHospital,
            ambulanceVehicleNumber,
            occurredAt: new Date().toISOString(),
          };
        }

        return null;
      });

    await this.publishNotificationSafely(completedEvent);
    return this.findOne(id);
  }

  private async publishNotificationSafely(
    event: NotificationEvent | null,
  ): Promise<void> {
    if (!event) {
      return;
    }

    try {
      await this.notificationQueue.publish(event);
    } catch (error: unknown) {
      this.logger.error(
        `Failed to publish notification event ${event.type} for booking ${event.bookingId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
