FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY migrations ./migrations
COPY src ./src
COPY scripts ./scripts
COPY public ./public
COPY openapi.yaml ./
EXPOSE 3000
EXPOSE 4000
CMD ["npm", "run", "start:demo"]
