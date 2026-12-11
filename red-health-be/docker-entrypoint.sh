#!/bin/sh
set -e

echo "Running database migrations..."
npm run migration:run:prod

echo "Seeding Hyderabad ambulances (idempotent)..."
npm run seed:prod

echo "Starting RapidDispatch API..."
exec node dist/main
