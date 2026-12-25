package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

var now = time.Date(2026, 12, 24, 23, 54, 0, 0, time.UTC)

func fixture(t testing.TB, name string) []byte {
	t.Helper()
	data, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

const header = "#YY MM DD hh mm MWD DPD WVHT\n"
const good = "2026 12 24 23 00 MM 12 0\n"

func TestBuoy(t *testing.T) {
	w, err := parseBuoy(fixture(t, "buoy.txt"), now)
	if err != nil || w.Height != 2.1 || w.Period != 17 || *w.From != 292 || !w.At.Equal(now.Add(-24*time.Minute)) {
		t.Fatal(w, err)
	}
	for _, row := range []string{"2026 12 24 23 30 292 17 MM", "2026 12 24 23 30 292 MM 2", "2026 12 24 23 30 361 17 2", "2026 12 24 23 30 200 31 2", "2026 12 24 23 30 200 17 21", "2026 12 24 23 30 200 17 NaN", "2026 12 25 00 55 200 17 2"} {
		w, err := parseBuoy([]byte(header+row+"\n"+good), now)
		if err != nil || w.Height != 0 || w.Period != 12 || w.From != nil {
			t.Error(row, w, err)
		}
	}
	if _, err := parseBuoy([]byte("<html>error</html>"), now); err == nil {
		t.Fatal("accepted HTML")
	}
}

func FuzzBuoy(f *testing.F) {
	f.Add(fixture(f, "buoy.txt"))
	f.Add([]byte(header + good))
	f.Fuzz(func(t *testing.T, b []byte) {
		if w, err := parseBuoy(b, now); err == nil {
			if w.At.After(now.Add(time.Hour)) || w.Height < 0 || w.Height > 20 || w.Period < 1 || w.Period > 30 {
				t.Fatal(w)
			}
		}
	})
}

func TestTides(t *testing.T) {
	g, err := parseLevels(fixture(t, "gauge.json"), false, now)
	if err != nil || g[0].Value != -.174 {
		t.Fatal(g, err)
	}
	h, err := parseLevels(fixture(t, "hilo.json"), true, now)
	if err != nil || len(h) != 12 {
		t.Fatal(h, err)
	}
	s := sea{gauge: &g[0], hilo: h}
	d := s.readings(now)
	if d.Tide.Trend != "falling" || d.Tide.Next.Value != -.559 {
		t.Fatal(d)
	}
	for _, body := range []string{string(fixture(t, "error.json")), `{"data":[{"t":"2026-12-24 23:48","v":""}]}`, "<html>"} {
		if _, err := parseLevels([]byte(body), false, now); err == nil {
			t.Error(body)
		}
	}
	if !strings.Contains(hiloURL(now), "begin_date=20261223") {
		t.Fatal(hiloURL(now))
	}
}

func TestStates(t *testing.T) {
	s := sea{waves: &wave{At: now}, gauge: &level{At: now}, hilo: []level{{now, 2, "high"}, {now.Add(2 * time.Hour), -1, "low"}}}
	for _, tc := range []struct {
		age         time.Duration
		waves, tide string
	}{
		{45 * time.Minute, "fresh", "fresh"}, {45*time.Minute + time.Second, "fresh", "predicted"},
		{2 * time.Hour, "fresh", "predicted"}, {2*time.Hour + time.Second, "stale", "unavailable"},
		{24 * time.Hour, "stale", "unavailable"}, {24*time.Hour + time.Second, "unavailable", "unavailable"},
	} {
		d := s.readings(now.Add(tc.age))
		if d.Waves.State != tc.waves || d.Tide.State != tc.tide {
			t.Error(tc, d)
		}
	}
	s.gauge = nil
	for _, tc := range []struct {
		age   time.Duration
		value float64
	}{
		{0, 2}, {30 * time.Minute, 1.561}, {time.Hour, .5}, {2 * time.Hour, -1},
	} {
		d := s.readings(now.Add(tc.age))
		if d.Tide.State != "predicted" || d.Tide.Value != tc.value || !d.Tide.At.Equal(now.Add(tc.age)) {
			t.Error(tc, d)
		}
	}
	if s.readings(now.Add(-time.Second)).Tide.State != "unavailable" {
		t.Fatal("before predictions")
	}
}

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestFetch(t *testing.T) {
	defer func() { client.Transport = nil }()
	var body *strings.Reader
	var data string
	status := 200
	client.Transport = transport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("User-Agent") != "bay-readings/1.0" || (r.URL.String() == buoyURL && r.Header.Get("Range") != "bytes=0-4095") {
			t.Error(r.Header)
		}
		body = strings.NewReader(data)
		return &http.Response{StatusCode: status, Body: io.NopCloser(body), ContentLength: -1}, nil
	})
	var s sea
	data = header + time.Now().UTC().Format("2006 01 02 15 04") + " MM 12 0\n"
	if err := s.update(t.Context(), buoyURL); err != nil {
		t.Fatal(err)
	}
	saved := s.waves
	status = 206
	data = header + strings.Repeat(" ", 4096-len(header)-len(good)+1) + good + "more"
	if err := s.update(t.Context(), buoyURL); err == nil || body.Len() != 5 || s.waves != saved {
		t.Fatal(err, body.Len())
	}
	for _, status = range []int{400, 200} {
		data = string(fixture(t, "error.json"))
		if err := s.update(t.Context(), gaugeURL); err == nil {
			t.Error(status)
		}
	}
	data = string(fixture(t, "gauge.json")) + strings.Repeat(" ", 65536)
	if err := s.update(t.Context(), gaugeURL); err == nil || body.Len() != len(data)-65536 {
		t.Fatal(err, body.Len())
	}
}

func TestRetries(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		waits := []int{0, 30, 60, 120, 240, 360, 360, 360, 30}
		last := time.Now()
		i := 0
		poll(ctx, "test", 6*time.Minute, func() error {
			if time.Since(last) != time.Duration(waits[i])*time.Second {
				t.Fatal(i, time.Since(last))
			}
			last = time.Now()
			i++
			if i == len(waits) {
				cancel()
			}
			if i == 7 {
				return nil
			}
			return errors.New("offline")
		}, func(d time.Duration) time.Duration { return d })
		if i != len(waits) {
			t.Fatal(i)
		}
	})
}

func TestHTTP(t *testing.T) {
	var s sea
	for _, tc := range []struct {
		method, path string
		code         int
	}{
		{"GET", "/v1/sea", 200}, {"GET", "/healthz", 503}, {"HEAD", "/healthz", 503}, {"HEAD", "/v1/sea", 200}, {"POST", "/v1/sea", 405}, {"GET", "/", 404},
	} {
		w := httptest.NewRecorder()
		s.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, nil))
		if w.Code != tc.code {
			t.Error(tc, w.Code)
		}
		if tc.code == 404 || tc.code == 405 {
			continue
		}
		cache := "public, max-age=60"
		if tc.path == "/healthz" {
			cache = "no-store"
		}
		for key, value := range map[string]string{"Content-Type": "application/json", "Cache-Control": cache, "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff"} {
			if w.Header().Get(key) != value {
				t.Error(key)
			}
		}
		if tc.method == "HEAD" && w.Body.Len() != 0 {
			t.Error("HEAD body")
		}
		if tc.method == "GET" && strings.TrimSpace(w.Body.String()) != `{"waves":{"state":"unavailable"},"tide":{"state":"unavailable"}}` {
			t.Error(w.Body)
		}
	}
	s.waves = &wave{At: time.Now()}
	s.gauge = &level{At: time.Now()}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, httptest.NewRequest("GET", "/healthz", nil))
	if w.Code != 200 || !json.Valid(w.Body.Bytes()) || strings.Contains(w.Body.String(), "from_deg") {
		t.Fatal(w.Body)
	}
}
