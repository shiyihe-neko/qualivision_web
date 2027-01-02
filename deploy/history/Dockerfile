FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node server/googleHistory.mjs server/googleHistory.mjs
COPY --chown=node:node scripts/google-history-server.mjs scripts/google-history-server.mjs
USER node
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "scripts/google-history-server.mjs"]
