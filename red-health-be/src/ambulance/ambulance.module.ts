import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AmbulanceController } from './ambulance.controller';
import { AmbulanceService } from './ambulance.service';
import { Ambulance } from './entities/ambulance.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Ambulance])],
  controllers: [AmbulanceController],
  providers: [AmbulanceService],
  exports: [TypeOrmModule, AmbulanceService],
})
export class AmbulanceModule {}
