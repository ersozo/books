FROM oven/bun:1.5.0-slim AS manifests
WORKDIR /app
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

# All dependencies plus sources. compose.dev.yaml runs this stage with src/ mounted.
FROM manifests AS dev
RUN bun install --frozen-lockfile
COPY . .

FROM dev AS web
RUN bun run build

FROM manifests AS production
RUN bun install --frozen-lockfile --production --filter @books/api
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY --from=web /app/apps/web/dist /app/public
RUN mkdir /data && chown bun:bun /data
ENV NODE_ENV=production DATABASE_PATH=/data/books.sqlite WEB_DIR=/app/public PORT=3000
USER bun
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD bun -e "process.exit((await fetch('http://localhost:3000/api/health')).ok ? 0 : 1)"
WORKDIR /app/apps/api
CMD ["bun", "src/index.ts"]
