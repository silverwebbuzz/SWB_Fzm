# Development image for the API. Source is bind-mounted by docker-compose for hot reload.
# procps gives `ps`, which nest --watch needs (tree-kill) to stop the old server on reload.
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates procps && rm -rf /var/lib/apt/lists/*
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @swb/api
COPY apps/api apps/api
WORKDIR /app/apps/api
RUN pnpm exec prisma generate
EXPOSE 4000
CMD ["pnpm", "docker:dev"]
