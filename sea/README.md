# Monterey Bay readings

The bay on the front page follows the real waves and tide. A browser can't read the wave buoy's file, because NOAA sends it without a CORS header. This service reads NOAA buoy 46236 and tide gauge 9413450 and gives the page one short answer.

It uses only the Go standard library and keeps the last good readings in memory. All times are UTC.

## The answer

`GET /v1/sea` always returns 200. Public caches may keep it for 60 seconds.

```json
{
  "waves": {
    "state": "fresh", "at": "2026-12-24T23:30:00Z",
    "height_m": 2.1, "period_s": 17, "from_deg": 292
  },
  "tide": {
    "state": "fresh", "at": "2026-12-24T23:48:00Z",
    "level_m": -0.174, "trend": "falling",
    "next": {"type": "low", "at": "2026-12-25T01:06:00Z", "level_m": -0.559}
  }
}
```

| Source | Asked | `state` |
| --- | --- | --- |
| Waves | every 8 to 10 minutes | `fresh` up to 2 hours old, `stale` up to 24 hours, then `unavailable` |
| Tide | every 5 to 6 minutes | `fresh` up to 45 minutes old, then `predicted` |
| High and low tides | twice a day | They fill in `trend`, `next` and a `predicted` level |

An `unavailable` source has no other fields. `from_deg` is missing when the buoy reports no direction. Levels are in metres above mean lower low water (MLLW).

A `predicted` level is a half cosine between the last tide and the next one, and its `at` is the time of the request. Without a prediction for now, the tide is `unavailable`.

A failed poll leaves the last reading in place until it expires. The service tries again after 30 seconds, and waits twice as long after each failure, up to the usual interval.

`GET /healthz` returns the same document, uncached, with status 503 when either source is `unavailable`.

## Run and test

```sh
go run .                                      # listens on :8080, or on ADDR
gofmt -l . && go vet ./... && go test -race ./...
go test -fuzz=FuzzBuoy -fuzztime=20s
```

The tests use saved answers from NOAA in `testdata/` and never go online.

## Deploy

The image holds one binary and the CA certificates, about 10 MB, and runs as an unprivileged user. `compose.yaml` starts it read-only, without capabilities, with 64 MB of memory and no published port. It joins the `edge` network of [Classmap Transit](https://github.com/JMBugarin/classmap-transit). The only other container there is the Caddy ingress, which forwards `GET /v1/sea` and nothing else. The transit API and its database are on another network.

```sh
TAG=$(git rev-parse --short HEAD)
docker build --platform linux/arm64 -t bay-readings:$TAG .
docker save bay-readings:$TAG | gzip | ssh $HOST docker load
scp compose.yaml $HOST:/opt/bay-readings/
ssh $HOST "cd /opt/bay-readings && echo TAG=$TAG > .env && docker compose up -d"
```
