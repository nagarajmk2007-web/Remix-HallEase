FROM gcc:13-bookworm AS c_builder

WORKDIR /app
COPY Makefile ./
COPY backend ./backend
COPY tests ./tests
RUN make all && make test

FROM node:22-bookworm-slim AS ui_builder

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
RUN npx vite build

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=c_builder /app/build/hallease_server /app/hallease_server
COPY --from=ui_builder /app/dist /app/dist
COPY src/assets ./src/assets
RUN mkdir -p /app/data/uploads/halls

ENV PORT=3000
ENV HALLEASE_DB_PATH=/app/data/hallease.db
ENV HALLEASE_UPLOAD_DIR=/app/data/uploads
EXPOSE 3000

CMD ["/app/hallease_server", "--webroot", "dist"]
