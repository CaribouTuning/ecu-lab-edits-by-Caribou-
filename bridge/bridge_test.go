// SPDX-License-Identifier: GPL-3.0-or-later

//go:build linux

package main

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// session is the real nisprog, from NISPROG, on a pretend serial port. Its kernels need only
// be files: the pretend ECU does not run them.
func session(t *testing.T) *Session {
	t.Helper()
	real := os.Getenv("NISPROG")
	if real == "" {
		t.Skip("set NISPROG to a built nisprog")
	}
	dir := t.TempDir()
	shim := filepath.Join(dir, "tty.so")
	if out, err := exec.Command("gcc", "-shared", "-fPIC", "-o", shim, "testdata/tty.c", "-ldl").CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	run := filepath.Join(dir, "nisprog")
	if err := os.WriteFile(run, []byte("#!/bin/sh\nLD_PRELOAD="+shim+" exec "+real+"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	k := filepath.Join(dir, "kernel.bin")
	_ = os.WriteFile(k, make([]byte, 3500), 0o644)
	s := &Session{binary: run, tmp: dir, save: filepath.Join(dir, "backups"), kernel: func(string) string { return k }, st: Status{Phase: idle},
		setup: []string{"npconf p3 0"}}
	t.Cleanup(s.drop)
	return s
}

func settle(t *testing.T, s *Session) Status {
	t.Helper()
	for end := time.Now().Add(100 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		s.mu.Lock()
		busy := s.busy
		s.mu.Unlock()
		if !busy {
			return s.status()
		}
	}
	t.Fatalf("did not settle: %+v", s.status())
	return Status{}
}

func readECU(t *testing.T, s *Session, e *fakeECU) Status {
	t.Helper()
	if err := s.start([]string{idle, ready}, reading, func(string) (string, error) { return s.read(e.path, deviceByName("7058")) }); err != nil {
		t.Fatal(err)
	}
	return settle(t, s)
}

func tuneOf(rom []byte) []byte {
	b := bytes.Clone(rom)
	b[0x5010] ^= 3
	b[0x9100] ^= 1
	seal(b)
	return b
}

func must(t *testing.T, st Status, phase string) {
	t.Helper()
	if st.Phase != phase {
		t.Fatalf("phase %q, want %q: %s\n%s", st.Phase, phase, st.Error, strings.Join(st.Log, "\n"))
	}
}

func TestReadWriteAndFinish(t *testing.T) {
	t.Parallel()
	rom := madeUpROM()
	s, e := session(t), plug(t, rom)
	e.deafFor = 1 // the first wake-up is missed
	st := readECU(t, s, e)
	must(t, st, ready)
	if st.EcuID != "CF43D" || !bytes.Equal(s.holds, rom) {
		t.Fatal("the read is not the ECU's", st.EcuID)
	}
	if b, err := os.ReadFile(st.Backup); err != nil || !bytes.Equal(b, rom) {
		t.Fatal("no good backup", err)
	}
	if e.erases != 0 || e.writes != 0 {
		t.Fatal("reading wrote to the ECU")
	}
	tuned := tuneOf(rom)
	came := bytes.Clone(rom) // as from an app that knows only the whole-file checksum
	came[0x5010] ^= 3
	came[0x9100] ^= 1
	sealWhole(came)
	if n, err := s.write(came); err != nil || n < 3 {
		t.Fatal(n, err)
	}
	if p := s.status().Phase; p != writing {
		t.Fatal("still", p)
	}
	st = settle(t, s)
	must(t, st, written)
	if !strings.Contains(st.Note, "second checksum") {
		t.Fatal(st.Note)
	}
	if !bytes.Equal(e.rom, tuned) {
		t.Fatal("the ECU does not hold the tune")
	}
	if e.erases != 4 { // 0x5000, 0x8000, and the two that hold the checksums
		t.Fatalf("%d blocks erased", e.erases)
	}
	if err := s.finish(false); err != nil {
		t.Fatal(err)
	}
	must(t, settle(t, s), idle)
	if e.resets != 1 || e.kernel {
		t.Fatal("the ECU was not restarted")
	}
}

func TestCablePulledWhileWriting(t *testing.T) {
	t.Parallel()
	rom := madeUpROM()
	s, e := session(t), plug(t, rom)
	must(t, readECU(t, s, e), ready)
	e.quietAt = 40
	tuned := tuneOf(rom)
	if _, err := s.write(tuned); err != nil {
		t.Fatal(err)
	}
	st := settle(t, s)
	must(t, st, interrupted)
	if !strings.Contains(st.Error, "LEAVE THE IGNITION ON") {
		t.Fatal(st.Error)
	}
	if e.resets != 0 {
		t.Fatal("the ECU was restarted half written")
	}
	if s.finish(false) == nil {
		t.Fatal("let the ECU be restarted half written")
	}
	// Back in place: writing again finds the kernel and finishes.
	e.mu.Lock()
	e.silent, e.quietAt = false, 0
	e.mu.Unlock()
	if _, err := s.write(tuned); err != nil {
		t.Fatal(err)
	}
	must(t, settle(t, s), written)
	if !bytes.Equal(e.rom, tuned) {
		t.Fatal("not whole after the second try")
	}
}

func TestLaptopDiesWhileWriting(t *testing.T) {
	t.Parallel()
	rom := madeUpROM()
	s, e := session(t), plug(t, rom)
	must(t, readECU(t, s, e), ready)
	e.quietAt = 40
	if _, err := s.write(tuneOf(rom)); err != nil {
		t.Fatal(err)
	}
	for e.erases == 0 {
		time.Sleep(20 * time.Millisecond)
	}
	_ = s.np.cmd.Process.Kill()
	settle(t, s)
	if e.resets != 0 {
		t.Fatal("restarted half written")
	}
	e.mu.Lock()
	e.silent, e.quietAt = false, 0
	e.mu.Unlock()
	again := session(t)
	again.save = s.save
	again.recall()
	must(t, again.status(), interrupted)
	if err := again.restore(); err != nil {
		t.Fatal(err)
	}
	must(t, settle(t, again), written)
	if !bytes.Equal(e.rom, rom) || e.resets != 0 {
		t.Fatal("the backup is not back")
	}
	if _, err := os.Stat(s.unfinished()); err == nil {
		t.Fatal("still marked unfinished")
	}
}

func TestReadsAgain(t *testing.T) {
	t.Parallel()
	s, e := session(t), plug(t, madeUpROM())
	must(t, readECU(t, s, e), ready)
	must(t, readECU(t, s, e), ready)
}

func TestBadByteIsFoundAndBackupGoesBack(t *testing.T) {
	t.Parallel()
	rom := madeUpROM()
	s, e := session(t), plug(t, rom)
	must(t, readECU(t, s, e), ready)
	e.badByteAt = 12
	if _, err := s.write(tuneOf(rom)); err != nil {
		t.Fatal(err)
	}
	must(t, settle(t, s), interrupted)
	if e.resets != 0 {
		t.Fatal("restarted while wrong")
	}
	if err := s.restore(); err != nil {
		t.Fatal(err)
	}
	must(t, settle(t, s), written)
	if !bytes.Equal(e.rom, rom) {
		t.Fatal("the backup is not back")
	}
}

func TestSaysWhyItCannotRead(t *testing.T) {
	t.Parallel()
	s, e := session(t), plug(t, madeUpROM())
	e.running = true
	st := readECU(t, s, e)
	must(t, st, idle)
	if !strings.Contains(st.Error, "engine is running") {
		t.Fatal(st.Error)
	}
	half := madeUpROM()
	copy(half[1<<19:], half[:1<<19])
	s2, e2 := session(t), plug(t, half)
	if st := readECU(t, s2, e2); st.Phase != idle || !strings.Contains(st.Error, "smaller chip") {
		t.Fatal(st.Error)
	}
}

func TestRefusesFiles(t *testing.T) {
	rom, d := madeUpROM(), deviceByName("7058")
	bad := func(want string, change func(b []byte) []byte) {
		t.Helper()
		if _, _, err := checkTune(rom, change(bytes.Clone(rom)), d); err == nil || !strings.Contains(err.Error(), want) {
			t.Fatalf("want %q, got %v", want, err)
		}
	}
	bad("same as", func(b []byte) []byte { return b })
	bad("not this ECU's file", func(b []byte) []byte { return b[:1<<19] })
	bad("boot code", func(b []byte) []byte { b[4]++; seal(b); return b })
	bad("checksum is wrong", func(b []byte) []byte { b[0x9000]++; return b })
	if _, _, err := checkTune(func() []byte { b := bytes.Clone(rom); b[0x9000]++; sealWhole(b); return b }(), rom, d); err == nil || !strings.Contains(err.Error(), "second checksum") {
		t.Fatal(err)
	}
	bad("another car's", func(b []byte) []byte {
		for i := 0x9000; i < 0x80000; i++ {
			b[i] ^= 0x55
		}
		seal(b)
		return b
	})
	// An app that knows only the whole-file checksum: the block's is put right here.
	half := bytes.Clone(rom)
	half[0x9100] ^= 1
	want := bytes.Clone(half)
	seal(want)
	sealWhole(half)
	if out, n, err := checkTune(rom, half, d); err != nil || n < 3 || !bytes.Equal(out, want) {
		t.Fatal(n, err)
	}
}

// nisrom, by the author of nisprog, must agree about every checksum, before and after.
func TestNisromAgrees(t *testing.T) {
	bin := os.Getenv("NISROM")
	if bin == "" {
		t.Skip("set NISROM to a built nisrom")
	}
	rom := madeUpROM()
	half := bytes.Clone(rom)
	half[0x9100] ^= 1
	sealWhole(half)
	out, _, err := checkTune(rom, half, deviceByName("7058"))
	if err != nil {
		t.Fatal(err)
	}
	for name, f := range map[string][]byte{"original": rom, "tune as it came": half, "tune as written": out} {
		dir := t.TempDir()
		_ = os.WriteFile(filepath.Join(dir, "f.bin"), f, 0o600)
		c := exec.Command(bin, "f.bin")
		c.Dir = dir
		text, err := c.CombinedOutput()
		if err != nil {
			t.Fatalf("%v %s", err, text)
		}
		said := strings.Join(strings.Fields(string(text)), " ")
		std, alt := strings.Contains(said, "std cks? 1"), strings.Contains(said, "alt cks? 1")
		if !std || alt == (name == "tune as it came") {
			t.Fatalf("%s: whole %v, block %v\n%s", name, std, alt, text)
		}
	}
}

func TestOnlyAnswersWithTheCode(t *testing.T) {
	s := &Session{st: Status{Phase: idle}}
	srv := httptest.NewServer(handler(s, "ABCD-EFGH"))
	defer srv.Close()
	ask := func(method, path, code string) (int, string) {
		r, _ := http.NewRequest(method, srv.URL+path, strings.NewReader("{}"))
		r.Header.Set("X-Bridge-Code", code)
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(b)
	}
	if c, _ := ask("GET", "/status", "abcdefgh"); c != 200 {
		t.Fatal(c)
	}
	if c, _ := ask("GET", "/rom", "WRONG"); c != 401 {
		t.Fatal(c)
	}
	if c, b := ask("POST", "/write", "ABCD-EFGH"); c != 409 || !strings.Contains(b, "read the ECU first") {
		t.Fatal(c, b)
	}
	if c, _ := ask("POST", "/read", "ABCD-EFGH"); c != 400 {
		t.Fatal(c)
	}
	if portName.MatchString("/dev/x\nflrom") || portName.MatchString("COM3 x") {
		t.Fatal("a port name can carry a command")
	}
}
