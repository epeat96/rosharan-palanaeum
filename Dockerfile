# Stage 1: Build the Astro site
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm ci

# Copy the rest of the application
COPY . .

# Set base path for prod build
ENV BASE_PATH=/rosharan-palanaeum

# Build the Astro site (now in SSR mode)
RUN npm run build

# Stage 2: Serve the Astro site using Node
FROM node:22-alpine

WORKDIR /app

# Copy the built output from the builder stage
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY drizzle.config.ts ./
COPY drizzle ./drizzle
COPY src/lib/schema.ts ./src/lib/

# Expose port 80 and set host/port env variables for the Node adapter
ENV HOST=0.0.0.0
ENV PORT=80
EXPOSE 80

CMD ["node", "./dist/server/entry.mjs"]
