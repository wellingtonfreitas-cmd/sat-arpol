FROM node:22-alpine
# ffmpeg: converte áudios e vídeos enviados para a base de conhecimento antes da transcrição
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY server/package.json ./server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY server ./server
COPY web ./web
# roda sem privilégios de administrador do sistema (a pasta de dados continua gravável)
RUN chown -R node:node /app
USER node
ENV PORT=8787
EXPOSE 8787
CMD ["node", "server/server.js"]
