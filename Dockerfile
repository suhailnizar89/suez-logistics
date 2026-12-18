FROM node:22-alpine
WORKDIR /app

# install server dependencies first (better layer caching)
COPY server/package.json server/package-lock.json* ./server/
RUN cd server && (npm ci --omit=dev || npm install --omit=dev)

# website + server
COPY . .

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    COOKIE_SECURE=true \
    TRUST_PROXY=true

# enquiries and customers are stored in /data – mount a persistent disk here
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "server/server.js"]
