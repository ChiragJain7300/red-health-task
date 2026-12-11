import { Injectable } from '@nestjs/common';
import { CreateAmbulanceDto } from './dto/create-ambulance.dto';
import { UpdateAmbulanceDto } from './dto/update-ambulance.dto';

@Injectable()
export class AmbulanceService {
  create(createAmbulanceDto: CreateAmbulanceDto) {
    void createAmbulanceDto;
    return 'This action adds a new ambulance';
  }

  findAll() {
    return 'This action returns all ambulance';
  }

  findOne(id: number) {
    return `This action returns a #${id} ambulance`;
  }

  update(id: number, updateAmbulanceDto: UpdateAmbulanceDto) {
    void updateAmbulanceDto;
    return `This action updates a #${id} ambulance`;
  }

  remove(id: number) {
    return `This action removes a #${id} ambulance`;
  }
}
