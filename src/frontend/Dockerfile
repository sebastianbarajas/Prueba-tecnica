FROM node:24-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY src/backend/package.json src/backend/package.json
COPY src/frontend/package.json src/frontend/package.json

RUN npm ci

COPY . .

ARG BACKEND_URL
ENV BACKEND_URL=${BACKEND_URL}

RUN npm run build -w frontend

EXPOSE 3000

CMD ["npm", "run", "start", "-w", "frontend"]
