FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY migrations ./migrations
COPY src ./src
COPY scripts ./scripts
COPY public ./public
EXPOSE 3000
CMD ["npm", "run", "start:demo"]

