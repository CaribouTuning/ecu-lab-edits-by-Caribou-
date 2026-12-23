// SPDX-License-Identifier: GPL-3.0-or-later

package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

const version = "1.0.0"

var listPorts = ports

// newCode is what the person types into the app to pair it with this program.
func newCode() string {
	const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = letters[int(b[i])%len(letters)]
	}
	return string(b[:4]) + "-" + string(b[4:])
}

func plain(code string) string {
	return strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(code))
}

// handler answers the app. Any page may ask, because the app is opened as a file and has no
// address of its own; only one that has the code from this program's window is answered.
func handler(s *Session, code string) http.Handler {
	var guess sync.Mutex
	mux := http.NewServeMux()
	reply := func(w http.ResponseWriter, status int, v any) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(v)
	}
	done := func(w http.ResponseWriter, err error) {
		if err != nil {
			reply(w, http.StatusConflict, map[string]string{"error": err.Error()})
			return
		}
		reply(w, http.StatusAccepted, s.status())
	}
	mux.HandleFunc("GET /status", func(w http.ResponseWriter, _ *http.Request) {
		reply(w, 200, map[string]any{"version": version, "ports": listPorts(), "devices": devices, "session": s.status()})
	})
	mux.HandleFunc("POST /read", func(w http.ResponseWriter, r *http.Request) {
		var b struct{ Port, Device string }
		if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&b); err != nil {
			reply(w, 400, map[string]string{"error": "bad request"})
			return
		}
		d := deviceByName(b.Device)
		if d == nil || !portName.MatchString(b.Port) {
			reply(w, 400, map[string]string{"error": "choose the cable's port and the ECU's chip"})
			return
		}
		done(w, s.start([]string{idle, ready, written}, reading, func(string) (string, error) { return s.read(b.Port, d) }))
	})
	send := func(w http.ResponseWriter, pick func() []byte) {
		s.mu.Lock()
		rom := pick()
		s.mu.Unlock()
		if rom == nil {
			reply(w, 404, map[string]string{"error": "nothing has been read"})
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		_, _ = w.Write(rom)
	}
	mux.HandleFunc("GET /rom", func(w http.ResponseWriter, _ *http.Request) { send(w, func() []byte { return s.holds }) })
	mux.HandleFunc("GET /original", func(w http.ResponseWriter, _ *http.Request) { send(w, func() []byte { return s.first }) })
	mux.HandleFunc("POST /write", func(w http.ResponseWriter, r *http.Request) {
		rom, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
		if err == nil {
			_, err = s.write(rom)
		}
		done(w, err)
	})
	mux.HandleFunc("POST /restore", func(w http.ResponseWriter, _ *http.Request) { done(w, s.restore()) })
	mux.HandleFunc("POST /finish", func(w http.ResponseWriter, r *http.Request) {
		done(w, s.finish(r.URL.Query().Get("force") == "yes"))
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Access-Control-Allow-Headers", "content-type, x-bridge-code")
		h.Set("Access-Control-Allow-Private-Network", "true")
		h.Set("Cache-Control", "no-store")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if subtle.ConstantTimeCompare([]byte(plain(r.Header.Get("X-Bridge-Code"))), []byte(plain(code))) != 1 {
			// One wrong guess a second, however many ask at once.
			guess.Lock()
			time.Sleep(time.Second)
			guess.Unlock()
			reply(w, http.StatusUnauthorized, map[string]string{"error": "that is not the code in the Garage Bridge window"})
			return
		}
		mux.ServeHTTP(w, r)
	})
}
