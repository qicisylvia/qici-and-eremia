FROM node:22.14-alpine

WORKDIR /app
COPY --chown=node:node . .
RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=8080
ENV DATA_DIR=/app/data

# Zeabur mounts persistent volumes after the image is built. Those mounts are
# commonly root-owned, so the process must be able to create the SQLite file.
EXPOSE 8080
CMD ["node", "src/server.js"]
