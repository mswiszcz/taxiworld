FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json shared/package.json
COPY server/package.json server/package.json
COPY client/package.json client/package.json
COPY portal/package.json portal/package.json

RUN npm ci --omit=dev --workspace=shared --workspace=server --include-workspace-root=false

COPY shared/src shared/src
COPY shared/data shared/data
COPY server/src server/src
COPY server/migrations server/migrations
COPY server/ads server/ads

ENV NODE_ENV=production
ENV PORT=3000
ENV STORAGE_MODE=lean
ENV PAID_ADS_ENABLED=false
ENV OWN_ACCOUNTS_ENABLED=false

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--import", "tsx", "server/src/main.ts"]
