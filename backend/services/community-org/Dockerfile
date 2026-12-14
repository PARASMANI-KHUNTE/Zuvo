FROM node:20-alpine

WORKDIR /app

# Copy root package files to handle workspaces
COPY package*.json ./
COPY services/community-org/package.json ./services/community-org/
COPY shared/package.json ./shared/

RUN npm install

# Copy shared and service files
COPY shared ./shared
COPY services/community-org ./services/community-org

EXPOSE 8012

CMD ["npm", "start", "-w", "services/community-org"]
