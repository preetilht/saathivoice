# syntax=docker/dockerfile:1
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
# Type-check and build once, then serve the optimised bundle with `vite preview`.
# It uses the same /api + /ws proxy as dev, without HMR sockets or on-demand transforms on a judge's machine.
RUN npm run build
ENV API_TARGET=http://server:4000
EXPOSE 5173
HEALTHCHECK --interval=5s --timeout=3s --start-period=5s --retries=10 \
  CMD wget -qO- http://127.0.0.1:5173/ >/dev/null || exit 1
CMD ["npx", "vite", "preview", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]
