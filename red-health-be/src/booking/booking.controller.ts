import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { BookingService, PaginatedBookingsResponse } from './booking.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { Booking } from './entities/booking.entity';

@ApiTags('bookings')
@Controller('bookings')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new ambulance booking' })
  @ApiCreatedResponse({
    description: 'Booking created in requested status with initial history',
  })
  @ApiBadRequestResponse({
    description: 'Invalid booking input payload',
  })
  create(@Body() createBookingDto: CreateBookingDto): Promise<Booking> {
    return this.bookingService.create(createBookingDto);
  }

  @Get()
  @ApiOperation({
    summary: 'List bookings with optional status/priority filters and paging',
  })
  @ApiOkResponse({
    description: 'Paginated list of bookings ordered with critical first',
  })
  @ApiBadRequestResponse({
    description: 'Invalid query filter or pagination parameter',
  })
  findAll(
    @Query() query: ListBookingsQueryDto,
  ): Promise<PaginatedBookingsResponse> {
    return this.bookingService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a single booking with assigned ambulance and status history',
  })
  @ApiParam({
    name: 'id',
    description: 'Booking UUID',
    format: 'uuid',
  })
  @ApiOkResponse({
    description: 'Booking details with ordered status history',
  })
  @ApiBadRequestResponse({ description: 'Invalid booking UUID' })
  @ApiNotFoundResponse({ description: 'Booking not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Booking> {
    return this.bookingService.findOne(id);
  }
}
