# --- Stage 1: build the static site ---
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# --- Stage 2: serve it with nginx (runs as a non-root user, listens on 8080) ---
FROM nginxinc/nginx-unprivileged:1.27-alpine
# Where nginx forwards /api requests. Override per environment.
ENV BACKEND_URL=http://backend:3000
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
