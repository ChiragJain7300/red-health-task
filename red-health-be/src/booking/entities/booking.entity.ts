import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Ambulance } from '../../ambulance/entities/ambulance.entity';
import { BookingPriority, BookingStatus } from './booking.enums';
import { BookingStatusHistory } from './booking-status-history.entity';

export { BookingPriority, BookingStatus } from './booking.enums';

@Entity('bookings')
@Index('idx_bookings_status_priority', ['status', 'priority'])
@Index('uq_bookings_active_ambulance', ['assignedAmbulanceId'], {
  unique: true,
  where:
    "assigned_ambulance_id IS NOT NULL AND status NOT IN ('completed', 'cancelled')",
})
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'patient_name',
  })
  patientName!: string;

  @Column({
    type: 'varchar',
    length: 30,
  })
  phone!: string;

  @Column({
    type: 'double precision',
    name: 'pickup_lat',
  })
  pickupLat!: number;

  @Column({
    type: 'double precision',
    name: 'pickup_lng',
  })
  pickupLng!: number;

  @Column({
    type: 'varchar',
    length: 150,
    name: 'destination_hospital',
  })
  destinationHospital!: string;

  @Column({
    type: 'enum',
    enum: BookingPriority,
    enumName: 'booking_priority_enum',
  })
  priority!: BookingPriority;

  @Column({
    type: 'enum',
    enum: BookingStatus,
    enumName: 'booking_status_enum',
    default: BookingStatus.REQUESTED,
  })
  status!: BookingStatus;

  @Column({
    type: 'uuid',
    name: 'assigned_ambulance_id',
    nullable: true,
  })
  assignedAmbulanceId!: string | null;

  @ManyToOne(() => Ambulance, (ambulance) => ambulance.bookings, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'assigned_ambulance_id' })
  assignedAmbulance!: Ambulance | null;

  @Column({
    type: 'integer',
    name: 'eta_minutes',
    nullable: true,
  })
  etaMinutes!: number | null;

  @OneToMany(() => BookingStatusHistory, (history) => history.booking)
  statusHistory?: BookingStatusHistory[];

  @CreateDateColumn({
    type: 'timestamptz',
    name: 'created_at',
  })
  createdAt!: Date;

  @UpdateDateColumn({
    type: 'timestamptz',
    name: 'updated_at',
  })
  updatedAt!: Date;
}
