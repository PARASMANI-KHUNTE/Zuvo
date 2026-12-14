FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
COPY services/marketplace/package.json ./services/marketplace/
COPY shared/package.json ./shared/

RUN npm install

COPY shared ./shared
COPY services/marketplace ./services/marketplace

EXPOSE 8009

CMD ["npm", "start", "-w", "services/marketplace"]
