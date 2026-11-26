FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache openjdk21-jdk
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache openjdk21-jdk bash procps
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
RUN mkdir -p /app/data/minecraft-server
EXPOSE 3001 25565
CMD ["node", "dist/main"]
