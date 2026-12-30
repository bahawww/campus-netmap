# Image produksi campus-netmap: build sekali, start tanpa internet.
#   docker build -t campus-netmap .
#   docker run -d -p 3073:3073 -v /path/data:/data --env-file .env.local campus-netmap
# Server kustom (server/index.ts) menyajikan klien lewat next() dari .next/ hasil `next build`.
# Output standalone tidak bisa dipakai (server kustom), jadi runtime membawa node_modules sendiri, dirampingkan di bawah.
FROM node:22-alpine AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# gcc hanya untuk helper ICMP sweep (satu soket datagram, 213 host selesai dekat timeout 2 dtk)
RUN apk add --no-cache gcc musl-dev
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# .next/cache (cache Turbopack, puluhan MB) dibuang di stage ini supaya tidak masuk layer runtime
RUN npx next build && gcc -O2 -o /icmp-sweep scripts/icmp-sweep.c && rm -rf .next/cache

FROM node:22-alpine
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN apk add --no-cache iputils-tracepath
ENV NODE_ENV=production NETMAP_DATA=/data PORT=3073 NODE_OPTIONS="--disable-warning=ExperimentalWarning"
COPY package.json package-lock.json ./
# Perampingan node_modules runtime (semua terukur, lihat laporan F1-B):
# - klien sudah dibundel Turbopack ke .next/static; pustaka sisi-klien tidak pernah di-import server/ maupun next() produksi
# - biner SWC (~100 MB per libc), sharp/@img dan playwright hanya perlu saat build/dev/next/image; next() produksi tidak memuatnya
#   selama tidak ada next.config.ts di runtime (config .ts memaksa SWC; tanpa file config next() memakai bawaan)
# Mengimpor salah satunya dari server/ akan gagal keras saat start, bukan diam-diam.
RUN npm ci --omit=dev && npm cache clean --force \
 && cd node_modules \
 && rm -rf three lucide-react recharts es-toolkit @reduxjs @fontsource-variable @lucasmarkes \
           @next/swc-* @next/safe-image-optimization* @img sharp playwright playwright-core @playwright
# node harus bisa menulis .next saat runtime (next() menyimpan cache prerender di .next/server)
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /icmp-sweep /usr/local/bin/icmp-sweep
COPY server ./server
COPY shared ./shared
COPY scripts/probe.mjs scripts/stair-data-fix.mjs ./scripts/
COPY public ./public
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3073
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "server/index.ts"]
