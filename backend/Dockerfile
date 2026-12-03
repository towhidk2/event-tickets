# One image for both the API and the email worker:
#   API:    node src/server.js  (default)
#   Worker: node src/worker.js

# --- Stage 1: install production dependencies only ---
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# --- Stage 2: small runtime image ---
FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY migrations ./migrations
COPY src ./src

# The official image ships a non-root "node" user (uid 1000).
USER node
EXPOSE 3000 9100
CMD ["node", "src/server.js"]
