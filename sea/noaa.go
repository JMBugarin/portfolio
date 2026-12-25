package main

import (
	"encoding/json"
	"errors"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
)

const buoyURL = "https://www.ndbc.noaa.gov/data/realtime2/46236.txt"
const tideURL = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?station=9413450&datum=MLLW&time_zone=gmt&units=metric&format=json"
const gaugeURL = tideURL + "&product=water_level&date=latest"

func hiloURL(now time.Time) string {
	return tideURL + "&product=predictions&interval=hilo&range=96&begin_date=" + now.UTC().AddDate(0, 0, -1).Format("20060102")
}

type wave struct {
	At     time.Time `json:"at"`
	Height float64   `json:"height_m"`
	Period float64   `json:"period_s"`
	From   *float64  `json:"from_deg,omitempty"`
}

func parseBuoy(body []byte, now time.Time) (*wave, error) {
	header, rows, ok := strings.Cut(string(body), "\n")
	if !ok {
		return nil, errors.New("missing buoy header")
	}
	columns := strings.Fields(strings.TrimPrefix(header, "#"))
	var idx []int
	for _, name := range strings.Fields("YY MM DD hh mm WVHT DPD MWD") {
		i := slices.Index(columns, name)
		if i < 0 {
			return nil, errors.New("missing column " + name)
		}
		idx = append(idx, i)
	}
	for line := range strings.SplitSeq(rows, "\n") {
		fields := strings.Fields(line)
		if len(fields) != len(columns) || strings.HasPrefix(line, "#") {
			continue
		}
		var f [8]string
		for i, j := range idx {
			f[i] = fields[j]
		}
		at, err := time.Parse("2006 01 02 15 04", strings.Join(f[:5], " "))
		if err != nil || at.After(now.Add(time.Hour)) {
			continue
		}
		height, e1 := strconv.ParseFloat(f[5], 64)
		period, e2 := strconv.ParseFloat(f[6], 64)
		if e1 != nil || e2 != nil || !(height >= 0 && height <= 20 && period >= 1 && period <= 30) {
			continue
		}
		w := &wave{At: at, Height: height, Period: period}
		if f[7] != "MM" {
			d, err := strconv.ParseFloat(f[7], 64)
			if err != nil || !(d >= 0 && d <= 360) {
				continue
			}
			w.From = &d
		}
		return w, nil
	}
	return nil, errors.New("no usable waves")
}

type level struct {
	At    time.Time `json:"at"`
	Value float64   `json:"level_m"`
	Type  string    `json:"type,omitempty"`
}

type sample struct{ T, V, Type string }

func parseLevels(body []byte, predictions bool, now time.Time) ([]level, error) {
	var response struct {
		Data, Predictions []sample
		Error             *struct{ Message string }
	}
	if err := json.Unmarshal(body, &response); err != nil {
		return nil, err
	}
	if response.Error != nil {
		return nil, errors.New(response.Error.Message)
	}
	rows := response.Data
	if predictions {
		rows = response.Predictions
	}
	if (!predictions && len(rows) != 1) || (predictions && len(rows) < 2) {
		return nil, errors.New("missing tide data")
	}
	levels := make([]level, len(rows))
	for i, r := range rows {
		at, e1 := time.Parse("2006-01-02 15:04", r.T)
		v, e2 := strconv.ParseFloat(r.V, 64)
		if e1 != nil || e2 != nil || math.IsNaN(v) || math.IsInf(v, 0) {
			return nil, errors.New("invalid tide reading")
		}
		levels[i] = level{At: at, Value: v}
		if !predictions {
			if at.After(now.Add(time.Hour)) {
				return nil, errors.New("future gauge reading")
			}
			continue
		}
		switch r.Type {
		case "H":
			levels[i].Type = "high"
		case "L":
			levels[i].Type = "low"
		default:
			return nil, errors.New("invalid tide type")
		}
		if i > 0 && (!at.After(levels[i-1].At) || levels[i].Type == levels[i-1].Type) {
			return nil, errors.New("invalid tide sequence")
		}
	}
	return levels, nil
}
