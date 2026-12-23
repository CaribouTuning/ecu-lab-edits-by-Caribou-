// SPDX-License-Identifier: GPL-3.0-or-later

package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Where a session stands. "ready" is the only phase a write starts from; "interrupted" means
// a write did not finish and the ECU must not lose power until one does.
const (
	idle        = "idle"
	reading     = "reading"
	ready       = "ready"
	writing     = "writing"
	written     = "written"
	interrupted = "interrupted"
)

type Status struct {
	Phase    string   `json:"phase"`
	Message  string   `json:"message"`
	Error    string   `json:"error,omitempty"`
	Progress float64  `json:"progress"`
	Note     string   `json:"note,omitempty"`
	EcuID    string   `json:"ecuId,omitempty"`
	Device   string   `json:"device,omitempty"`
	Backup   string   `json:"backup,omitempty"`
	Log      []string `json:"log"`
}

type Session struct {
	mu     sync.Mutex
	busy   bool
	st     Status
	np     *Nisprog
	dev    *Device
	holds  []byte // what the ECU held when it was last read or written whole
	first  []byte // what it held when this session began
	port   string
	setup  []string // more nisprog settings, for the tests
	lost   bool     // the last write failed, so the link has to be found again
	binary string
	kernel func(name string) string
	save   string // folder for backups
	tmp    string
}

func (s *Session) status() Status {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := s.st
	st.Log = append([]string{}, s.st.Log...)
	return st
}

func (s *Session) log(line string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.st.Log = append(s.st.Log, line)
	if len(s.st.Log) > 200 {
		s.st.Log = s.st.Log[len(s.st.Log)-200:]
	}
}

func (s *Session) say(phase, message string, progress float64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.st.Phase, s.st.Message, s.st.Progress = phase, message, progress
}

// start runs one job at a time. A job that fails leaves the phase it returns.
func (s *Session) start(from []string, to string, job func(was string) (string, error)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.busy {
		return errors.New("still busy with the last job")
	}
	ok := false
	for _, f := range from {
		ok = ok || s.st.Phase == f
	}
	if !ok {
		return fmt.Errorf("not possible while the session is %q", s.st.Phase)
	}
	s.busy = true
	// Already the new phase when the request is answered, so a poll cannot see the old one.
	was := s.st.Phase
	s.st.Phase, s.st.Error, s.st.Message, s.st.Progress, s.st.Note = to, "", "", 0, ""
	release := stayAwake()
	go func() {
		defer release()
		phase, err := job(was)
		s.mu.Lock()
		defer s.mu.Unlock()
		s.busy = false
		s.st.Phase = phase
		if err != nil {
			s.st.Error = err.Error()
			s.st.Message = ""
		}
	}()
	return nil
}

func (s *Session) drop() {
	if s.np != nil {
		s.np.quit()
		s.np = nil
	}
	s.holds, s.first = nil, nil
}

var (
	ecuIDLine = regexp.MustCompile(`ECUID:\s*([0-9A-Z]{5})`)
	totalLine = regexp.MustCompile(`\(total:\s*(\d+)\)`)
	dumpLine  = regexp.MustCompile(`dump @ 0x([0-9A-Fa-f]+)`)
	blockLine = regexp.MustCompile(`checking block (\d+)/(\d+)`)
	chunkLine = regexp.MustCompile(`chunk @ 0x([0-9A-Fa-f]+)`)
	portName  = regexp.MustCompile(`^(COM\d{1,3}|/dev/[A-Za-z0-9._/-]{1,120})$`)
)

func reason(out string) string {
	switch l := strings.ToLower(out); {
	case strings.Contains(l, "engine running"):
		return "the engine is running. Turn it off, then the ignition back on"
	case strings.Contains(l, "low battery voltage"):
		return "the ECU says the battery is low. Put a charger on it"
	case strings.Contains(l, "electrical loads"):
		return "the ECU sees something drawing power. Turn off the lights, fan and radio"
	case strings.Contains(l, "wrong kernel for silicon"):
		return "the chip chosen is the other kind of SH7055. Nothing was changed. Turn the ignition off and on, and read again with the other one"
	case strings.Contains(l, "keyset unknown"):
		return "nisprog does not know the key for this ECU"
	}
	return ""
}

func fail(what, out string) error {
	if r := reason(out); r != "" {
		return errors.New(what + ": " + r)
	}
	return errors.New(what)
}

// open starts nisprog and tells it about the cable.
func (s *Session) open() error {
	np, err := startNisprog(s.binary, s.log)
	if err != nil {
		return err
	}
	s.np = np
	port := s.port
	if strings.HasPrefix(port, "COM") {
		port = `\\.\` + port
	}
	for _, c := range append([]string{"set interface dumb", "set port " + port, "set dumbopts 0x48", "set l1protocol iso14230", "set l2protocol iso14230",
		"set initmode fast", "set testerid 0xfc", "set destaddr 0x10", "set addrtype phys"}, s.setup...) {
		if _, err := np.run(c, 10*time.Second, nil); err != nil {
			return err
		}
	}
	return nil
}

// revive finds the kernel again after the cable or nisprog was lost. The ECU keeps running it
// for as long as it has power.
func (s *Session) revive() error {
	if s.np != nil {
		s.np.quit()
		s.np = nil
	}
	if err := s.open(); err != nil {
		return err
	}
	var out string
	for try := 0; try < 6; try++ {
		s.say(writing, "Finding the ECU again", 0)
		_, _ = s.np.run("nc", 20*time.Second, nil)
		_, _ = s.np.run("setdev "+strings.SplitN(s.dev.Name, "-", 2)[0], 10*time.Second, nil)
		var err error
		if out, err = s.np.run("initk", 20*time.Second, nil); err != nil {
			return err
		}
		if strings.Contains(out, "Connected to kernel") {
			return nil
		}
		_, _ = s.np.run("npdisc", 10*time.Second, nil, "\n> ")
		time.Sleep(400 * time.Millisecond)
	}
	return errors.New("the ECU was not found again. LEAVE THE IGNITION ON, check both ends of the cable, and try again")
}

// read connects, loads the kernel into the ECU's memory, copies the ROM and has the ECU
// itself confirm the copy. It writes nothing to the ECU's flash.
func (s *Session) read(port string, d *Device) (string, error) {
	if s.np != nil {
		// The ECU goes back to its own program before it is asked who it is again.
		_, _ = s.np.run("stopkernel", 10*time.Second, nil)
		time.Sleep(time.Second)
	}
	s.drop()
	s.mu.Lock()
	s.dev = d
	s.st = Status{Phase: reading, Device: d.Name}
	s.mu.Unlock()
	s.say(reading, "Connecting to the ECU", 0)
	s.port = port
	give := func(err error) (string, error) { s.drop(); return idle, err }
	if err := s.open(); err != nil {
		return give(err)
	}
	np := s.np
	// The wake-up pulse is timed by the computer and does not always land.
	var out string
	var err error
	for try := 1; ; try++ {
		if out, err = np.run("nc", 20*time.Second, nil); err != nil {
			return give(err)
		}
		if strings.Contains(out, "Connected to ECU") && ecuIDLine.MatchString(out) {
			break
		}
		if strings.Contains(out, "Could not open") || strings.Contains(out, "Open failed") {
			return give(errors.New("the cable's port would not open. Close any other program using it, the app's own Car page included"))
		}
		if try == 6 {
			return give(errors.New("the ECU did not answer. Check that the ignition is on with the engine off, and that this is a K-line (KKL) cable, not an ELM327 adapter"))
		}
		s.say(reading, fmt.Sprintf("Connecting to the ECU, try %d", try+1), 0)
		_, _ = np.run("npdisc", 10*time.Second, nil)
		time.Sleep(400 * time.Millisecond)
	}
	id := ecuIDLine.FindStringSubmatch(out)[1]
	if strings.Contains(out, "keyset unknown") {
		return give(fail("could not unlock ECU "+id, out))
	}
	s.mu.Lock()
	s.st.EcuID = id
	s.mu.Unlock()

	if out, err = np.run("setdev "+strings.SplitN(d.Name, "-", 2)[0], 10*time.Second, nil); err != nil || !strings.Contains(out, "now using") {
		return give(fail("nisprog does not know this chip", out))
	}
	s.say(reading, "Starting the reader in the ECU's memory", 0)
	if out, err = np.run("runkernel "+s.kernel(d.Kernel), 30*time.Second, nil); err != nil {
		return give(err)
	}
	if !strings.Contains(out, "You may now use kernel-specific commands") {
		return give(fail("the ECU did not start the reader", out))
	}

	file := filepath.Join(s.tmp, "read.bin")
	if out, err = np.run("dumpmem "+file+" 0 0", 30*time.Second, func(l string) {
		if m := dumpLine.FindStringSubmatch(l); m != nil {
			at, _ := strconv.ParseInt(m[1], 16, 64)
			s.say(reading, "Reading the ECU", 0.9*float64(at)/float64(d.Size))
		}
	}); err != nil {
		return give(err)
	}
	rom, err := os.ReadFile(file)
	if err != nil {
		return give(errors.New("nothing was read"))
	}
	if err := looksRead(rom, d); err != nil {
		return give(fmt.Errorf("the read is not whole: %w", err))
	}
	s.say(reading, "The ECU is checking the copy", 0.9)
	n, err := s.differs(file, reading, 0.9, 0.1)
	if err != nil {
		return give(err)
	}
	if n != 0 {
		return give(errors.New("the copy does not match the ECU, so the line is unreliable. Read again; if it repeats, change the cable"))
	}
	name := filepath.Join(s.save, fmt.Sprintf("%s-%s.bin", id, time.Now().Format("2006-01-02-150405")))
	if err := os.MkdirAll(s.save, 0o755); err == nil {
		err = os.WriteFile(name, rom, 0o444)
	}
	if err != nil {
		return give(fmt.Errorf("the backup could not be saved: %w", err))
	}
	s.mu.Lock()
	s.holds, s.first, s.lost = rom, rom, false
	s.st.Backup = name
	s.mu.Unlock()
	s.say(ready, "Read, checked and backed up", 1)
	return ready, nil
}

// differs has the ECU compare its flash with a file, by checksums of every 256 bytes, and
// returns how many erase blocks are not the same.
func (s *Session) differs(file, phase string, from, span float64) (int, error) {
	out, err := s.np.run("flverif "+file, 30*time.Second, func(l string) {
		if m := blockLine.FindStringSubmatch(l); m != nil {
			a, _ := strconv.ParseFloat(m[1], 64)
			b, _ := strconv.ParseFloat(m[2], 64)
			s.say(phase, "The ECU is checking the copy", from+span*a/(b+1))
		}
	})
	if err != nil {
		return 0, err
	}
	m := totalLine.FindStringSubmatch(out)
	if m == nil {
		return 0, fail("the ECU did not finish checking", out)
	}
	return strconv.Atoi(m[1])
}

// put makes the ECU hold `rom`. nisprog compares every block with the ECU first and erases
// only those that differ, so putting the same file again after a fault finishes the job.
func (s *Session) put(rom []byte, what string) (string, error) {
	file := filepath.Join(s.tmp, "write.bin")
	if err := os.WriteFile(file, rom, 0o600); err != nil {
		return s.after(), err
	}
	if s.lost {
		if err := s.revive(); err != nil {
			return s.after(), err
		}
	}
	s.lost = true
	if err := s.remember(); err != nil {
		return s.after(), fmt.Errorf("the write was not started: %w", err)
	}
	s.say(writing, "Comparing with the ECU", 0)
	out, err := s.np.run("flrom "+file, 30*time.Second, nil, "\n> ")
	if err != nil {
		return interrupted, err
	}
	m := totalLine.FindStringSubmatch(out)
	if m == nil || strings.HasSuffix(out, mainPrompt) {
		// Nothing has been erased yet.
		return s.untouched(), fail("the ECU did not finish comparing, so nothing was written", out)
	}
	if m[1] != "0" {
		s.say(writing, "Writing the "+what+". Do not touch the car, the cable or the laptop", 0.05)
		out, err = s.np.run("y", 60*time.Second, func(l string) {
			if m := chunkLine.FindStringSubmatch(l); m != nil {
				at, _ := strconv.ParseInt(m[1], 16, 64)
				s.say(writing, "Writing the "+what+". Do not touch the car, the cable or the laptop", 0.05+0.75*float64(at)/float64(len(rom)))
			}
		})
	} else {
		out, err = s.np.run("n", 30*time.Second, nil)
	}
	if err == nil && strings.Contains(strings.ToLower(out), "wrong kernel for silicon") {
		return s.untouched(), fail("not written", out)
	}
	if err != nil || (m[1] != "0" && !strings.Contains(out, "Reflash complete")) {
		return interrupted, fail("the write stopped part way. LEAVE THE IGNITION ON: the ECU is still listening. Write again, or put the backup back", out)
	}
	n, err := s.differs(file, writing, 0.8, 0.2)
	if err != nil || n != 0 {
		return interrupted, errors.New("the ECU does not hold the whole file yet. LEAVE THE IGNITION ON. Write again, or put the backup back")
	}
	s.mu.Lock()
	s.holds = bytes.Clone(rom)
	s.lost = false
	s.mu.Unlock()
	_ = os.Remove(s.unfinished())
	s.say(written, "Written, and the ECU confirms every byte", 1)
	return written, nil
}

// pending is what is kept on disk while a write is under way, so that a laptop that dies half
// way can finish the job: the ECU keeps listening for as long as the ignition is on.
type pending struct{ Backup, Port, Device, EcuID string }

func (s *Session) unfinished() string { return filepath.Join(s.save, "unfinished-write.json") }

func (s *Session) remember() error {
	st := s.status()
	b, err := json.Marshal(pending{st.Backup, s.port, s.dev.Name, st.EcuID})
	if err != nil {
		return err
	}
	return os.WriteFile(s.unfinished(), b, 0o600)
}

// recall picks up a write that an earlier run of this program did not finish.
func (s *Session) recall() {
	b, err := os.ReadFile(s.unfinished())
	if err != nil {
		return
	}
	var p pending
	if json.Unmarshal(b, &p) != nil {
		return
	}
	d := deviceByName(p.Device)
	rom, err := os.ReadFile(p.Backup)
	if d == nil || err != nil || len(rom) != d.Size || !portName.MatchString(p.Port) {
		return
	}
	s.dev, s.port, s.first, s.lost = d, p.Port, rom, true
	s.st = Status{Phase: interrupted, EcuID: p.EcuID, Device: d.Name, Backup: p.Backup,
		Error: "the last write did not finish. If the ignition has stayed on, LEAVE IT ON, plug the cable in and put the backup back"}
}

// untouched is after, for a write that stopped before anything was erased.
func (s *Session) untouched() string {
	phase := s.after()
	if phase == ready {
		_ = os.Remove(s.unfinished())
	}
	return phase
}

// after is the phase to go back to when a write did not begin.
func (s *Session) after() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.holds == nil {
		return interrupted
	}
	return ready
}

func (s *Session) write(rom []byte) (int, error) {
	s.mu.Lock()
	base, dev := s.first, s.dev
	s.mu.Unlock()
	if base == nil {
		return 0, errors.New("read the ECU first")
	}
	out, n, err := checkTune(base, rom, dev)
	if err != nil {
		return 0, err
	}
	note := ""
	if !bytes.Equal(out, rom) {
		note = "The file's second checksum was put right before writing, so the ECU holds a corrected copy of your file"
	}
	rom = out
	return n, s.start([]string{ready, written, interrupted}, writing, func(was string) (string, error) {
		s.forget(was)
		s.mu.Lock()
		s.st.Note = note
		s.mu.Unlock()
		return s.put(rom, "tune")
	})
}

// forget marks what the ECU holds as unknown until a write is confirmed.
func (s *Session) forget(was string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if was == interrupted {
		s.holds = nil
	}
}

func (s *Session) restore() error {
	s.mu.Lock()
	base := s.first
	s.mu.Unlock()
	if base == nil {
		return errors.New("read the ECU first")
	}
	return s.start([]string{ready, written, interrupted}, writing, func(was string) (string, error) {
		s.forget(was)
		return s.put(base, "backup")
	})
}

// finish restarts the ECU on its own program and lets go of the port.
func (s *Session) finish(force bool) error {
	from := []string{idle, ready, written}
	if force {
		from = append(from, interrupted)
	}
	return s.start(from, idle, func(string) (string, error) {
		s.say(idle, "Restarting the ECU", 0)
		if s.np != nil {
			_, _ = s.np.run("stopkernel", 10*time.Second, nil)
			_, _ = s.np.run("npdisc", 10*time.Second, nil, "\n> ")
		}
		s.drop()
		_ = os.Remove(s.unfinished())
		s.say(idle, "Done. Turn the ignition off for ten seconds before starting the car", 1)
		return idle, nil
	})
}
