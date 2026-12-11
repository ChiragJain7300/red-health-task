import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AmbulanceService } from './ambulance.service';
import { Ambulance } from './entities/ambulance.entity';

@ApiTags('ambulances')
@Controller('ambulances')
export class AmbulanceController {
  constructor(private readonly ambulanceService: AmbulanceService) {}

  @Get()
  @ApiOperation({ summary: 'List all ambulances with their current status' })
  @ApiOkResponse({
    description: 'List of ambulances ordered by vehicle number',
  })
  findAll(): Promise<Ambulance[]> {
    return this.ambulanceService.findAll();
  }
}
