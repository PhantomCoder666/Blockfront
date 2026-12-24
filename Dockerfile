# syntax=docker/dockerfile:1
FROM node:22-alpine

WORKDIR /app

# Install only the backend runtime dependencies required by server.ts
# (avoids frontend peer-dependency conflicts and keeps container builds/startup fast)
RUN printf '{\n  "name": "blockfront-server",\n  "private": true,\n  "type": "module"\n}\n' > package.json \
  && npm install --no-audit --no-fund dotenv@^17.2.3 express@^4.21.2 ws@^8.23.4 zod@^4.6.7 tsx@^4.21.0

COPY server.ts ./
COPY src/shared ./src/shared

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["./node_modules/.bin/tsx", "server.ts"]
