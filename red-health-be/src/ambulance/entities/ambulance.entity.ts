import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Booking } from '../../booking/entities/booking.entity';

export enum AmbulanceType {
  BLS = 'BLS',
  ALS = 'ALS',
}

export enum AmbulanceStatus {
  AVAILABLE = 'available',
  BUSY = 'busy',
}

@Entity('ambulances')
export class Ambulance {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'vehicle_number',
    unique: true,
  })
  vehicleNumber!: string;

  @Column({
    type: 'enum',
    enum: AmbulanceType,
    enumName: 'ambulance_type_enum',
  })
  type!: AmbulanceType;

  @Column({
    type: 'double precision',
  })
  latitude!: number;

  @Column({
    type: 'double precision',
  })
  longitude!: number;

  @Column({
    type: 'enum',
    enum: AmbulanceStatus,
    enumName: 'ambulance_status_enum',
    default: AmbulanceStatus.AVAILABLE,
  })
  status!: AmbulanceStatus;

  @OneToMany(() => Booking, (booking) => booking.assignedAmbulance)
  bookings?: Booking[];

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
