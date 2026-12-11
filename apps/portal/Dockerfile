# Development image for the customer portal. Source is bind-mounted by docker-compose for hot reload.
FROM node:24-bookworm-slim
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/portal/package.json apps/portal/
RUN pnpm install --frozen-lockfile --filter @swb/portal
COPY apps/portal apps/portal
WORKDIR /app/apps/portal
EXPOSE 3000
CMD ["pnpm", "dev"]
