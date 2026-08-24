# LearnForge video transcoding worker
# FFmpeg is installed from Alpine packages (includes libx264 + AAC encoders)
FROM node:20-alpine

# ffmpeg  -> media transcoding engine used via fluent-ffmpeg
# bash    -> convenient for debugging (docker compose exec worker bash)
RUN apk add --no-cache ffmpeg bash

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY src ./src

CMD ["node", "src/worker.js"]
