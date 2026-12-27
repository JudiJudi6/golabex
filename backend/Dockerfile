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

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS runtime
RUN rm -r /usr/local/lib/node_modules /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

FROM runtime AS migrate
ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1 HOME=/tmp
WORKDIR /repo/backend
COPY --from=build /repo/node_modules /repo/node_modules
COPY --from=build /repo/backend/node_modules ./node_modules
COPY --from=build /repo/backend/package.json /repo/backend/prisma.config.ts ./
COPY --from=build /repo/backend/prisma ./prisma
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM runtime
ENV UV_THREADPOOL_SIZE=4
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/backend/dist ./dist
COPY backend/seed-photos ./seed-photos
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 CMD wget -qO /dev/null http://127.0.0.1:4000/api/v1/health || exit 1
CMD ["node", "dist/main.js"]
