FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/
RUN pnpm install --frozen-lockfile --filter backend
COPY backend/tsconfig.json backend/tsconfig.build.json backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma
COPY backend/src backend/src
RUN pnpm --filter backend build && pnpm --filter backend deploy --prod --legacy /out

FROM build AS migrate
WORKDIR /repo/backend
ENV HOME=/tmp
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
ENV UV_THREADPOOL_SIZE=4
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/backend/dist ./dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 CMD wget -qO /dev/null http://127.0.0.1:4000/api/v1/health || exit 1
CMD ["node", "dist/main.js"]
