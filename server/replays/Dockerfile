FROM node:22-alpine
WORKDIR /app
COPY server.mjs .
# /data belongs to the unprivileged user "node", so a new named volume is writable for it
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
CMD ["node", "server.mjs"]
