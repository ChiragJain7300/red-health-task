import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { BookingPriority, BookingStatus } from '../entities/booking.entity';
import { toStrictNumber } from './create-booking.dto';

export class ListBookingsQueryDto {
  @ApiPropertyOptional({
    description: 'Filter bookings by status',
    enum: BookingStatus,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({
    description: 'Filter bookings by priority',
    enum: BookingPriority,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(BookingPriority)
  priority?: BookingPriority;

  @ApiPropertyOptional({
    description: 'Page number (1-indexed)',
    default: 1,
    minimum: 1,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    description: 'Number of bookings per page',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
