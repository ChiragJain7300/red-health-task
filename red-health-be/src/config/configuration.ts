export interface AppConfig {
  port: number;
  nodeEnv: string;
  corsOrigin: string;
  databaseUrl: string;
  dbSsl: boolean;
  queueDriver: 'memory' | 'sqs';
  awsRegion: string;
  sqsEndpoint?: string;
  sqsQueueUrl?: string;
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '', 10) || 3001,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
  databaseUrl:
    process.env.DATABASE_URL ||
    process.env.NEON_DB_URL ||
    'postgresql://postgres:postgres@localhost:5432/rapiddispatch',
  dbSsl: process.env.DB_SSL === 'true',
  queueDriver: process.env.QUEUE_DRIVER === 'sqs' ? 'sqs' : 'memory',
  awsRegion: process.env.AWS_REGION ?? 'ap-south-1',
  sqsEndpoint: process.env.SQS_ENDPOINT || undefined,
  sqsQueueUrl: process.env.SQS_QUEUE_URL || undefined,
});
