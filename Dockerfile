# LOST SIGNAL — production image
# Builds the shared types, typechecks, bundles the client, and runs the
# single Node process that serves the API, WebSocket and static client.

FROM node:20-alpine AS build
WORKDIR /app

# Install dependencies from the lockfile.
COPY package.json package-lock.json ./
COPY packages ./packages
COPY server ./server
COPY client ./client
RUN npm ci

# Build shared types + client bundle.
RUN npm run build

# Runtime image: keep only what is needed to run.
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/server ./server
COPY --from=build /app/client/dist ./client/dist

ENV PORT=2567
ENV HOST=0.0.0.0
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
CMD ["npm", "start"]