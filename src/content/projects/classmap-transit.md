---
title: Classmap Transit
started: 2026-11-15
tint: ['#cde4e2', '#32505a']
summary: Serves live bus departures in Go. At 100 requests per second in one AWS zone, p95 latency was 1.65 ms.
description: The Go service behind Classmap's live buses. It takes in Santa Cruz METRO's realtime feed, keeps it in PostgreSQL and says how fresh its bus data is.
result:
  value: 1.65 ms
  label: p95 for departures at 100 requests a second, measured inside the same AWS zone.
stack: [Go, PostgreSQL, Docker, AWS EC2, Caddy, k6, React]
code: https://github.com/JMBugarin/classmap-transit
live:
  label: Classmap web map
  url: https://jmbugarin.github.io/ucsc-campus-router-v2/
problem: Classmap's web map could only show scheduled bus times, and students care about the bus that is actually coming. METRO publishes a live GTFS-Realtime feed, but a feed snapshot can arrive late, twice, out of order or malformed, and a worker that stalls mid-job could publish old data over new. The map also needs an honest answer when predictions are missing, instead of a blank list or a stale time shown as live.
solution: A Go service polls the feed and accepts each capture, its fetch record and a job in one transaction. Workers claim jobs with leases and fencing tokens, so a worker whose lease expired can't publish. Late, duplicate, conflicting and future-dated snapshots are classified instead of applied, and the live pointer never moves backwards. Every answer about buses says whether its data is fresh, stale or unavailable, and departures fall back to the published schedule when predictions aren't fresh. Replays run into their own namespace with a pinned clock and give the same fingerprint for the same inputs. I deployed it on one EC2 instance on November 17, 2026, then put a Caddy ingress in front that exposes only a short list of routes.
flow:
  - - name: METRO's live feed
      does: Fetched once a minute.
  - - name: Accept
      does: Save the snapshot and a job for it in one transaction.
  - - name: Publish
      does: A worker with a valid lease checks it. Late and repeated snapshots stop here.
  - - name: Answer
      does: Send the next departures, marked fresh, stale or unavailable.
results:
  - "Load test from a machine in the same AWS zone: 100 requests/s for 10 minutes, departures p95 1.64 to 1.65 ms (1.46 to 1.50 ms with the response cache), 0 errors and 0 dropped requests in all 6 runs."
  - "Without the stop index, 70% of requests hit the 5 s statement timeout on 1M rows. From my home connection the indexed p95 was 36 ms, almost all of it network."
  - "First 30 days live, from November 17 to December 17: its predictions were fresh 66.8% of the time. For the first 20 days that was 99.6%, and then the disk filled up. The 30 days cost about $17 at list prices."
  - "Recovery drill on the cloud host: after destroying the database volume, the service was ready again in 18.0 s and published fresh data in 19.6 s. 305 s of history was lost, which is the time since the last off-host backup."
  - "51 Go tests run with the race detector against a real PostgreSQL in CI, including a check that the served routes match the OpenAPI spec. CI also fuzzes the feed decoder and the time parser for 10 seconds each. The operator page has 4 Vitest and 6 Playwright tests."
struggles:
  - issue: "On December 7 the disk filled up and PostgreSQL went down for 17 days. The daily cleanup had been failing since November 27, because its deletes ran past the 5 s statement timeout meant for API queries. It stopped at that error every day, so old backups were never deleted either, and nothing was set up to tell me."
    fix: "The cleanup now runs without that timeout. It deletes old backups before it makes a new one, and won't start a backup that doesn't fit. Since December 26 AWS checks the service every five minutes and emails me after three misses in a row. A wider check, which also covers the disk and the cleanup, runs on GitHub four or five times a day. No stored data was lost, but nearly all of the feed from those 17 days is gone."
  - issue: "The recovery drill exposed a bug. Generation ids came from a sequence, and restoring an older backup rewound it, so ids 7 to 12 were reissued for different data. A client that cached an id could see the same id for different data."
    fix: "New ids take the larger of the next sequence value and the database clock in microseconds, then move the sequence up to match. A restore can rewind a sequence but not the clock. A test rewinds the sequence and deletes a published capture, the way a restore does, and checks the next id is larger."
  - issue: "The first schedule import on the cloud host failed. The 5 s statement timeout cancelled the 235,038-row stop-times COPY, though the whole import took about 2.5 s on my laptop."
    fix: "The import transaction lifts the timeout for itself only. It now takes 8.9 s on the host, and the timeout still guards every API query."
  - issue: "My first remote benchmark said departures took 36 ms at p95, and I couldn't tell how much of that was the service."
    fix: "I froze a new protocol and pushed it before sending any load, then ran k6 from an instance in the host's subnet. In-zone TCP connects take about 0.3 ms, so the service's own p95 is about 1.65 ms. I deleted the load instance and its rules afterwards."
next:
  - "Measure a second 30 days, from December 26 to January 24, now with an alarm watching. Count requests too, which nothing does yet."
  - "Restore the database from one of the daily disk snapshots I set up on December 26. So far I have only read a dump back from a manual snapshot."
  - "Benchmark through Caddy and TLS. The fast numbers bypass the ingress, and real users pay for TLS and their own internet path."
  - "Sample bus occupancy during the day. The feed reports it, but it has only been checked at night."
  - "Support a second agency. It handles only METRO today."
media:
  - kind: image
    group: interface
    src: media/classmap-transit/live-departures-1600.webp
    alt: The Classmap web map showing the Science Hill bus stop with two METRO service alerts and eight upcoming buses to downtown, each labeled on time, early or scheduled.
    caption: The Classmap web map at a campus stop, fed by this service. Fresh predictions say on time, early or late, and buses without one fall back to the schedule. METRO's alerts come from the service too. Captured December 28, 2026.
    width: 1600
    height: 900
---
### Decisions

- **Correctness in the database.** Acceptance, fencing and publication are transactions with row locks, so a crash or a stalled worker can't leave half a result or publish old data.
- **Say how fresh the data is.** Bus data is marked fresh, stale or unavailable from the feed's own time, even on a cache hit.
- **Expose as little as possible.** The API listens on localhost. The public ingress exposes only departures, feed status, vehicles, alerts, two opt-in posts, a status file for the outside check and the wave readings for this site. Admin and operator routes need SSH.
- **Freeze protocols before measuring.** Each benchmark's protocol was committed before its measured runs, and the raw output is in the repo.

### Limits

- One agency and one small server. Its predictions were fresh 66.8% of the time in its first 30 days, and requests aren't counted yet.
- The benchmarks use synthetic data and skip the TLS ingress.
- The daily database dumps stay on the server's own disk. AWS is set to snapshot that disk once a day and keep seven, so losing it can cost about 26 hours of bus history.
