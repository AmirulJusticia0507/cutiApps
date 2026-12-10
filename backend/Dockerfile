# ── Stage 1: build ────────────────────────────────────────
FROM golang:1.26-alpine AS builder

WORKDIR /app

ENV GOFLAGS=-mod=mod \
    CGO_ENABLED=0 \
    GOOS=linux

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN go build -trimpath -ldflags="-s -w" -o /server ./cmd/server

# ── Stage 2: runtime ──────────────────────────────────────
FROM alpine:3.20

WORKDIR /app

RUN apk add --no-cache ca-certificates tzdata

RUN addgroup -S app && adduser -S app -G app

COPY --from=builder /server /server
COPY --from=builder /app/docs ./docs

RUN mkdir -p /app/uploads && chown -R app:app /app

USER app

EXPOSE 8080

CMD ["/server"]
