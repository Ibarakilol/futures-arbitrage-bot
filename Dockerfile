FROM node:22.17-alpine AS base
WORKDIR /app
ENV HUSKY=0

FROM base AS deps
RUN apk add --no-cache --virtual .build-deps python3 make g++
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile && apk del .build-deps

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN yarn build

FROM builder AS production-deps
RUN yarn install --frozen-lockfile --production --ignore-scripts

FROM base AS runner
ENV NODE_ENV=production
RUN mkdir -p /data && chown node:node /data
COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
USER node
WORKDIR /data
VOLUME /data
CMD ["node", "/app/dist/index.js"]
