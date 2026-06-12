FROM node:22.14-alpine

WORKDIR /app
COPY --chown=node:node . .
RUN mkdir -p /app/data && chown node:node /app/data

ENV NODE_ENV=production
ENV PORT=8080
ENV DATA_DIR=/app/data

USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
