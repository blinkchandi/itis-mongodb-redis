FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --omit=dev

COPY api ./api
COPY data ./data

EXPOSE 3000

CMD ["node", "api/server.js"]
