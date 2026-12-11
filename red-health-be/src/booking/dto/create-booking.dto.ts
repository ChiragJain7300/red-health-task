import { ApiProperty } from '@nestjs/swagger';
import { Transform, TransformFnParams } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BookingPriority } from '../entities/booking.entity';

function trimIfString({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export function toStrictNumber({ value }: TransformFnParams): unknown {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return value;
    }
    const parsed = Number(trimmed);
    return Number.isNaN(parsed) ? value : parsed;
  }
  return value;
}

export class CreateBookingDto {
  @ApiProperty({
    description: 'Name of the patient',
    example: 'Aarav Sharma',
    maxLength: 100,
  })
  @Transform(trimIfString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  patientName!: string;

  @ApiProperty({
    description: 'Contact phone number for the booking',
    example: '+919876543210',
    maxLength: 30,
  })
  @Transform(trimIfString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone!: string;

  @ApiProperty({
    description: 'Latitude of the pickup location (-90 to 90)',
    example: 17.4156,
  })
  @Transform(toStrictNumber)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  pickupLat!: number;

  @ApiProperty({
    description: 'Longitude of the pickup location (-180 to 180)',
    example: 78.4347,
  })
  @Transform(toStrictNumber)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  pickupLng!: number;

  @ApiProperty({
    description: 'Name of the destination hospital',
    example: 'Apollo Hospital, Jubilee Hills',
    maxLength: 150,
  })
  @Transform(trimIfString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  destinationHospital!: string;

  @ApiProperty({
    description: 'Priority of the booking',
    enum: BookingPriority,
    example: BookingPriority.CRITICAL,
  })
  @IsEnum(BookingPriority)
  priority!: BookingPriority;
}
