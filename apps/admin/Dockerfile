# Development image for the back-office app. Source is bind-mounted by docker-compose for hot reload.
FROM node:24-bookworm-slim
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/admin/package.json apps/admin/
RUN pnpm install --frozen-lockfile --filter @swb/admin
COPY apps/admin apps/admin
WORKDIR /app/apps/admin
EXPOSE 3000
CMD ["pnpm", "dev"]
