# Stage 1: Build the Astro site
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm ci

# Copy the rest of the application
COPY . .

# Build the static site
RUN npm run build

# Stage 2: Serve with Nginx
FROM nginx:alpine

# Remove default nginx static assets
RUN rm -rf /usr/share/nginx/html/*

# Create the directory for the subpath
RUN mkdir -p /usr/share/nginx/html/rosharan-palanaeum

# Copy the built output from the builder stage into the subpath directory
COPY --from=builder /app/dist/ /usr/share/nginx/html/rosharan-palanaeum/

# Expose port 80
EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
