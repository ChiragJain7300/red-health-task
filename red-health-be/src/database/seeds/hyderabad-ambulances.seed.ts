import { DataSource } from 'typeorm';
import {
  Ambulance,
  AmbulanceStatus,
  AmbulanceType,
} from '../../ambulance/entities/ambulance.entity';

export interface SeedAmbulance {
  vehicleNumber: string;
  type: AmbulanceType;
  latitude: number;
  longitude: number;
  status: AmbulanceStatus;
}

export const HYDERABAD_AMBULANCES: SeedAmbulance[] = [
  {
    vehicleNumber: 'TS-09-EM-1001',
    type: AmbulanceType.ALS,
    latitude: 17.4156,
    longitude: 78.4347, // Banjara Hills
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1002',
    type: AmbulanceType.BLS,
    latitude: 17.4326,
    longitude: 78.4071, // Jubilee Hills
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1003',
    type: AmbulanceType.ALS,
    latitude: 17.4486,
    longitude: 78.3908, // Madhapur / HITEC City
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1004',
    type: AmbulanceType.BLS,
    latitude: 17.4401,
    longitude: 78.3489, // Gachibowli
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1005',
    type: AmbulanceType.ALS,
    latitude: 17.4622,
    longitude: 78.3568, // Kondapur
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1006',
    type: AmbulanceType.BLS,
    latitude: 17.4948,
    longitude: 78.3996, // Kukatpally
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1007',
    type: AmbulanceType.BLS,
    latitude: 17.4447,
    longitude: 78.4664, // Begumpet
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1008',
    type: AmbulanceType.ALS,
    latitude: 17.4399,
    longitude: 78.4983, // Secunderabad
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1009',
    type: AmbulanceType.BLS,
    latitude: 17.4241,
    longitude: 78.4581, // Somajiguda
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1010',
    type: AmbulanceType.BLS,
    latitude: 17.3984,
    longitude: 78.5583, // Uppal
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1011',
    type: AmbulanceType.ALS,
    latitude: 17.3457,
    longitude: 78.5522, // LB Nagar
    status: AmbulanceStatus.AVAILABLE,
  },
  {
    vehicleNumber: 'TS-09-EM-1012',
    type: AmbulanceType.BLS,
    latitude: 17.3753,
    longitude: 78.4987, // Malakpet
    status: AmbulanceStatus.AVAILABLE,
  },
];

export async function seedHyderabadAmbulances(
  dataSource: DataSource,
): Promise<{ inserted: number; total: number }> {
  const repo = dataSource.getRepository(Ambulance);
  const beforeCount = await repo.count();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(Ambulance)
    .values(HYDERABAD_AMBULANCES)
    .orIgnore()
    .execute();

  const afterCount = await repo.count();

  return {
    inserted: afterCount - beforeCount,
    total: afterCount,
  };
}
