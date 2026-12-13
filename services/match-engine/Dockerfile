FROM golang:alpine AS builder

ENV GOTOOLCHAIN=auto
WORKDIR /src

COPY go.mod ./
COPY *.go ./

RUN CGO_ENABLED=0 go build -o /match-engine .

FROM alpine:3.21

RUN apk add --no-cache ca-certificates
COPY --from=builder /match-engine /usr/local/bin/match-engine

ENV MATCH_ENGINE_PORT=8080
EXPOSE 8080

CMD ["match-engine"]
