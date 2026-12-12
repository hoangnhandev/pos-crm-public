# Multi-stage build for Next.js static export storefront
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package manifests & lockfile
COPY package.json bun.lock* ./

# Install dependencies with npm
RUN npm install

# Copy source code
COPY . .

# Build static export with NEXT_PUBLIC_API_URL baked in
ENV NEXT_PUBLIC_API_URL=https://pos-crm-template.withly.org
RUN npm run build

# Production server stage
FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/out /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
