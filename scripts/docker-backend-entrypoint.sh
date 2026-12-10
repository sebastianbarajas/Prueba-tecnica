#!/bin/sh
set -eu

npx prisma migrate deploy --schema src/database/schema.prisma
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types src/database/seed.ts
exec node src/backend/dist/main.js
