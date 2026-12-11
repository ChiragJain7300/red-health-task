import { DataSource, DataSourceOptions } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { config } from 'dotenv';
import configuration from './configuration';

export const getDatabaseConfig = (
  configService: ConfigService,
): DataSourceOptions => {
  const databaseUrl = configService.getOrThrow<string>('databaseUrl');
  const dbSsl = configService.get<boolean>('dbSsl') ?? false;

  return {
    type: 'postgres',
    url: databaseUrl,
    entities: [__dirname + '/../**/*.entity{.ts,.js}'],
    migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
    synchronize: false,
    ssl: dbSsl ? { rejectUnauthorized: false } : false,
  };
};

config();

const configService = new ConfigService(configuration());

export const AppDataSource = new DataSource(getDatabaseConfig(configService));
