import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Booking } from './booking.entity';
import { BookingStatus } from './booking.enums';

@Entity('booking_status_history')
@Index('idx_booking_status_history_booking_changed', ['bookingId', 'changedAt'])
export class BookingStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    type: 'uuid',
    name: 'booking_id',
  })
  bookingId!: string;

  @ManyToOne(() => Booking, (booking) => booking.statusHistory, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'booking_id' })
  booking?: Booking;

  @Column({
    type: 'enum',
    enum: BookingStatus,
    enumName: 'booking_status_enum',
    name: 'from_status',
    nullable: true,
  })
  fromStatus!: BookingStatus | null;

  @Column({
    type: 'enum',
    enum: BookingStatus,
    enumName: 'booking_status_enum',
    name: 'to_status',
  })
  toStatus!: BookingStatus;

  @CreateDateColumn({
    type: 'timestamptz',
    name: 'changed_at',
  })
  changedAt!: Date;
}
