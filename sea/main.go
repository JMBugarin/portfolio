package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"math/rand/v2"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"
)

var client = &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func fetch(ctx context.Context, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "bay-readings/1.0")
	buoy := url == buoyURL
	limit := int64(65536)
	if buoy {
		req.Header.Set("Range", "bytes=0-4095")
		limit = 4096
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 && !(buoy && res.StatusCode == 206) {
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	if !buoy && res.ContentLength > limit {
		return nil, errors.New("oversized JSON")
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, limit))
	if err != nil {
		return nil, err
	}
	if buoy && (len(body) == 4096 || res.StatusCode == 206) {
		body = body[:bytes.LastIndexByte(body, '\n')+1]
	}
	if !buoy && len(body) == int(limit) && res.ContentLength < 0 {
		return nil, errors.New("JSON reached read limit")
	}
	return body, nil
}

func poll(ctx context.Context, name string, interval time.Duration, update func() error, jitter func(time.Duration) time.Duration) {
	var retry time.Duration
	for ctx.Err() == nil {
		err := update()
		if ctx.Err() != nil {
			return
		}
		wait := interval
		if err != nil {
			if retry == 0 {
				slog.Warn("source failing", "source", name, "error", err)
			}
			retry = min(interval, max(30*time.Second, 2*retry))
			wait = retry
		} else if retry != 0 {
			slog.Info("source recovered", "source", name)
			retry = 0
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(jitter(wait)):
		}
	}
}

type sea struct {
	mu    sync.Mutex
	waves *wave
	gauge *level
	hilo  []level
}

func (s *sea) update(ctx context.Context, url string) error {
	body, err := fetch(ctx, url)
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	if url == buoyURL {
		w, err := parseBuoy(body, now)
		if err != nil {
			return err
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.waves == nil || !w.At.Before(s.waves.At) {
			s.waves = w
		}
	} else {
		levels, err := parseLevels(body, url != gaugeURL, now)
		if err != nil {
			return err
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		if url == gaugeURL {
			if s.gauge == nil || !levels[0].At.Before(s.gauge.At) {
				s.gauge = &levels[0]
			}
		} else if len(s.hilo) == 0 || !levels[len(levels)-1].At.Before(s.hilo[len(s.hilo)-1].At) {
			s.hilo = levels
		}
	}
	return nil
}

type document struct {
	Waves struct {
		State string `json:"state"`
		*wave
	} `json:"waves"`
	Tide struct {
		State string `json:"state"`
		*level
		Trend string `json:"trend,omitempty"`
		Next  *level `json:"next,omitempty"`
	} `json:"tide"`
}

func (s *sea) readings(now time.Time) document {
	s.mu.Lock()
	defer s.mu.Unlock()
	var d document
	w, t := &d.Waves, &d.Tide
	w.State, t.State = "unavailable", "unavailable"
	if s.waves != nil && now.Sub(s.waves.At) <= 24*time.Hour {
		w.wave = s.waves
		w.State = "stale"
		if now.Sub(w.At) <= 2*time.Hour {
			w.State = "fresh"
		}
	}
	i := 0
	for i < len(s.hilo) && !s.hilo[i].At.After(now) {
		i++
	}
	if s.gauge != nil && now.Sub(s.gauge.At) <= 45*time.Minute {
		t.State, t.level = "fresh", s.gauge
	} else if i > 0 && now.Equal(s.hilo[i-1].At) {
		t.State, t.level = "predicted", &level{At: now, Value: math.Round(s.hilo[i-1].Value*1000) / 1000}
	} else if i > 0 && i < len(s.hilo) {
		a, b := s.hilo[i-1], s.hilo[i]
		fraction := float64(now.Sub(a.At)) / float64(b.At.Sub(a.At))
		v := a.Value + (b.Value-a.Value)*(1-math.Cos(math.Pi*fraction))/2
		t.State, t.level = "predicted", &level{At: now, Value: math.Round(v*1000) / 1000}
	}
	if t.level != nil && i < len(s.hilo) {
		t.Next = &s.hilo[i]
		t.Trend = "falling"
		if t.Next.Type == "high" {
			t.Trend = "rising"
		}
	}
	return d
}

func (s *sea) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	health := r.URL.Path == "/healthz"
	if !health && r.URL.Path != "/v1/sea" {
		http.NotFound(w, r)
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		w.Header().Set("Allow", "GET, HEAD")
		w.WriteHeader(405)
		return
	}
	d := s.readings(time.Now().UTC())
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("Access-Control-Allow-Origin", "*")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", "public, max-age=60")
	status := 200
	if health {
		h.Set("Cache-Control", "no-store")
		if d.Waves.State == "unavailable" || d.Tide.State == "unavailable" {
			status = 503
		}
	}
	w.WriteHeader(status)
	if r.Method == "GET" {
		json.NewEncoder(w).Encode(d)
	}
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stderr, nil)))
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	var s sea
	start := func(name string, interval time.Duration, url func() string) {
		go poll(ctx, name, interval, func() error { return s.update(ctx, url()) }, func(d time.Duration) time.Duration { return d - rand.N(d/5) })
	}
	start("buoy", 10*time.Minute, func() string { return buoyURL })
	start("gauge", 6*time.Minute, func() string { return gaugeURL })
	start("hilo", 12*time.Hour, func() string { return hiloURL(time.Now()) })
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8080"
	}
	srv := &http.Server{Addr: addr, Handler: &s, ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second}
	done := make(chan struct{})
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()
		srv.Shutdown(shutdown)
		close(done)
	}()
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		slog.Error("listen", "error", err)
		os.Exit(1)
	}
	<-done
}
