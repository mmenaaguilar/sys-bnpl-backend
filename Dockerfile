FROM node:26.13.0-slim AS base
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json .npmrc ./

FROM base AS development
USER root
RUN apt-get update && apt-get install -y --no-install-recommends procps && rm -rf /var/lib/apt/lists/*
USER node
RUN npm ci
COPY --chown=node:node . .
CMD ["npx", "nest", "start", "--watch"]

FROM development AS build
RUN npm run build

FROM base AS production
ENV NODE_ENV=production
RUN npm ci --omit=dev
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node database/migrations ./database/migrations
CMD ["node", "dist/main.js"]
