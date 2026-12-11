import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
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

@Injectable()
export class BookingService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    private readonly dataSource: DataSource,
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
}
