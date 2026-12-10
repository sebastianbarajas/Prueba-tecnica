FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY src/backend/package.json src/backend/package.json
COPY src/frontend/package.json src/frontend/package.json

RUN npm ci

COPY . .

ENV DATABASE_URL=postgresql://tickets:tickets@db:5432/tickets

RUN npx prisma generate --schema src/database/schema.prisma

WORKDIR /app/src/backend
RUN ./node_modules/.bin/nest build
WORKDIR /app

EXPOSE 3001

CMD ["sh", "scripts/docker-backend-entrypoint.sh"]
