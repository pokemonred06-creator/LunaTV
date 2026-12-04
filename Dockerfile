ARG NODE_IMAGE=node:26.14.0-alpine3.24@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f
ARG GO_IMAGE=golang:1.27.4-alpine3.24@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280
ARG ALPINE_IMAGE=alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf

FROM ${GO_IMAGE} AS go-proxy
WORKDIR /build
COPY scripts/proxy/go.mod scripts/proxy/server.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /goproxy .

FROM ${NODE_IMAGE} AS node-runtime

FROM node-runtime AS web-builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    PNPM_DISABLE_SELF_UPDATE_CHECK=1
RUN npm install -g pnpm@12.25.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM ${ALPINE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    DISABLE_SECURE_COOKIES=true \
    HOSTNAME=0.0.0.0
RUN apk add --no-cache ca-certificates ffmpeg libatomic libstdc++ tzdata \
    && addgroup -S -g 1001 nodejs \
    && adduser -S -u 1001 -G nodejs nextjs \
    && install -d -o nextjs -g nodejs /app/data
# Node and Alpine use the same musl release. Package managers stay in the builder.
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/docker-entrypoint.sh /usr/local/bin/
COPY --from=go-proxy /goproxy /app/goproxy
COPY --from=web-builder --chown=1001:1001 /app/.next/standalone/ ./
COPY --from=web-builder --chown=1001:1001 /app/.next/static/ ./.next/static/
COPY --from=web-builder --chown=1001:1001 /app/public/ ./public/
COPY --chown=1001:1001 start.sh /app/start.sh
RUN chmod 0755 /app/start.sh
USER nextjs
EXPOSE 3000 8080
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["/app/start.sh"]

FROM ${GO_IMAGE} AS hongguo-builder
# Upstream #114 restores complete episode directories after v0.2.187.
ARG HONGGUO_COMMIT=912f7e8ac650281a8c1730dceea21409e0c90199
WORKDIR /build
RUN apk add --no-cache git \
    && git init -q \
    && git fetch --depth=1 https://github.com/aston314/hongguo-tv.git "$HONGGUO_COMMIT" \
    && git checkout --quiet --detach FETCH_HEAD \
    && test "$(git rev-parse HEAD)" = "$HONGGUO_COMMIT" \
    && CGO_ENABLED=0 go build -mod=readonly -trimpath -ldflags="-s -w" -o /hongguo-core ./core/cmd/hongguotv

FROM runtime AS short-drama
ENV HONGGUO_CORE_URL=http://127.0.0.1:18797 \
    HONGGUO_ANONYMOUS_DIR=/app/data/hongguo-anonymous \
    MINIREEL_CACHE_DIR=/tmp/hongguo-media
COPY --from=hongguo-builder /hongguo-core /app/hongguo-core
COPY --chown=1001:1001 scripts/start-short-drama-container.sh /app/start-short-drama-container.sh
CMD ["/app/start-short-drama-container.sh"]

FROM runtime AS runner
