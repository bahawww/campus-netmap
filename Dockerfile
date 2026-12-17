# Image produksi campus-netmap: build sekali, start tanpa internet.
#   docker build -t campus-netmap .
#   docker run -d -p 5173:5173 -v /path/data:/data --env-file .env.local campus-netmap
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npx next build

FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache iputils-tracepath
ENV NODE_ENV=production NETMAP_DATA=/data PORT=5173 NODE_OPTIONS="--disable-warning=ExperimentalWarning"
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/.next ./.next
COPY next.config.ts ./
COPY server ./server
COPY scripts/probe.mjs scripts/stair-data-fix.mjs ./scripts/
COPY public/data ./public/data
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 5173
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "server/index.ts"]
