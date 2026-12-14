FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
COPY services/live/package.json ./services/live/
COPY shared/package.json ./shared/

RUN npm install

COPY shared ./shared
COPY services/live ./services/live

EXPOSE 8011

CMD ["npm", "start", "-w", "services/live"]
