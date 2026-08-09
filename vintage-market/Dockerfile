# Zero-dependency app, so there is no install step and no build step.
# node:sqlite requires Node 22.5+.
FROM node:22-alpine

# tini reaps zombies and forwards SIGTERM, so `docker stop` closes the HTTP
# server cleanly instead of killing it mid-write to the SQLite file.
RUN apk add --no-cache tini

WORKDIR /app

COPY package.json ./
COPY server.js ./
COPY lib ./lib
COPY public ./public
COPY data/sample-inventory.csv ./data/sample-inventory.csv

# The database and any uploaded photos live on a volume; everything else in
# the image is disposable. Ownership is set before dropping to `node` so the
# unprivileged process can actually write there.
RUN mkdir -p /app/data /app/public/uploads && chown -R node:node /app/data /app/public/uploads

USER node

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    VM_DB=/app/data/market.db

EXPOSE 3000
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server.js"]
