# The store collector as a container: one collection every PARALLAX_COLLECT_MINUTES
# (default 10); finished work is skipped, so a quiet run takes a second.
# Google Play search needs a Chromium (PARALLAX_CHROME_PATH) and is left out here:
# run the collector on a host for it (host/install.sh).
FROM node:22-alpine
WORKDIR /collector
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit
COPY src ./src
USER node
ENV PARALLAX_COLLECT_MINUTES=10
CMD ["sh", "-c", "while true; do node src/cli.js collect || echo 'collection failed, retrying next time'; sleep $((PARALLAX_COLLECT_MINUTES * 60)); done"]
