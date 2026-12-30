# The whole app in one image: the built screens and the server.
FROM node:22-slim
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY app/package*.json app/
RUN npm ci --prefix app
COPY app app
RUN npm run build --prefix app && rm -rf app/node_modules
COPY backend/package*.json backend/
RUN npm ci --prefix backend
COPY backend backend
RUN cd backend && DATABASE_URL=postgresql://build@localhost/build npx prisma generate
WORKDIR /srv/backend
ENV UPLOADS_DIR=/data/uploads
EXPOSE 3060
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
