// SPDX-License-Identifier: GPL-3.0-or-later

//go:build linux

package main

import (
	"encoding/binary"
	"fmt"
	"math/rand/v2"
	"os"
	"sync"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

// fakeECU is a Nissan ECU on a half-duplex line: every byte sent to it comes back first, as
// on a real K-line. It answers as the stock program until the kernel is started, then as
// npkern does. It does not check the unlock key or run the kernel it is given; those are
// nisprog's and the car's.
type fakeECU struct {
	mu        sync.Mutex
	tty       *os.File
	path      string
	rom       []byte
	blocks    [][2]int
	kernel    bool
	open      bool // unprotected
	payload   int
	erases    int
	writes    int
	deafFor   int  // requests to ignore, as when the wake-up pulse is missed
	running   bool // the engine is running
	quietAt   int  // go silent at this write, until heard is called
	silent    bool
	badByteAt int // store a wrong byte at this write
	resets    int
}

func blocks7058() [][2]int {
	b := [][2]int{}
	for i := range 8 {
		b = append(b, [2]int{i * 0x1000, 0x1000})
	}
	b = append(b, [2]int{0x8000, 0x18000})
	for at := 0x20000; at < 0x100000; at += 0x20000 {
		b = append(b, [2]int{at, 0x20000})
	}
	return b
}

// madeUpROM is random but holds a valid whole-file sum and exclusive-or.
func madeUpROM() []byte {
	r := rand.New(rand.NewPCG(1, 2))
	rom := make([]byte, 1<<20)
	for i := range rom {
		rom[i] = byte(r.Uint32())
	}
	// The headers nisrom knows a 2005 to 2006 SH7058 file by.
	for at, text := range map[int]string{
		0x7000:  "LOADER13\x00\x00\x00\x00\x00\x00\x00\x00\x00DATABASE\x00\x00\x00Y\x00SH705823N\x00",
		0xf8000: "1CF43DMADEUP\x00\x00\x00\x00\x00DATABASE\x00\x00\x00Y\x00SH705823N\x00",
	} {
		copy(rom[at:], text)
	}
	for at, w := range map[int]uint32{0: 0xffff8000, 0x4c: blockFrom, 0x50: blockLast, 0x54: 0x2000} {
		binary.BigEndian.PutUint32(rom[0xf8050+at:], w)
	}
	seal(rom)
	return rom
}

const (
	sumAt, xorAt           = 0xffe00, 0xffe80
	blockSumAt, blockXorAt = 0x1400, 0x1404
	blockFrom, blockLast   = 0x8000, 0xf7ffd
)

// sealWhole makes only the whole-file checksum right, as an app that knows no other would.
func sealWhole(rom []byte) { sealAt(rom, nil) }

func seal(rom []byte) { sealAt(rom, rom[blockFrom:blockLast/4*4+4]) }

func sealAt(rom, part []byte) {
	var sum, xor uint32
	if part != nil {
		words(part, func(_ int, w uint32) { sum += w; xor ^= w })
		binary.BigEndian.PutUint32(rom[blockSumAt:], sum)
		binary.BigEndian.PutUint32(rom[blockXorAt:], xor)
		sum, xor = 0, 0
	}
	words(rom, func(at int, w uint32) {
		if at != sumAt && at != xorAt {
			sum += w
			xor ^= w
		}
	})
	binary.BigEndian.PutUint32(rom[sumAt:], sum)
	binary.BigEndian.PutUint32(rom[xorAt:], xor)
}

func plug(t *testing.T, rom []byte) *fakeECU {
	t.Helper()
	fd, err := syscall.Open("/dev/ptmx", syscall.O_RDWR|syscall.O_NOCTTY, 0)
	if err != nil {
		t.Skip("no pseudo-terminals here")
	}
	call := func(req uintptr, p unsafe.Pointer) {
		if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, uintptr(fd), req, uintptr(p)); e != 0 {
			t.Fatal(e)
		}
	}
	var n, unlock int32
	call(syscall.TIOCSPTLCK, unsafe.Pointer(&unlock))
	call(syscall.TIOCGPTN, unsafe.Pointer(&n))
	e := &fakeECU{tty: os.NewFile(uintptr(fd), "ptmx"), path: fmt.Sprintf("/dev/pts/%d", n), rom: append([]byte{}, rom...), blocks: blocks7058()}
	// Hold the other end open, raw, so the line survives nisprog closing it.
	other, err := os.OpenFile(e.path, os.O_RDWR|syscall.O_NOCTTY, 0)
	if err != nil {
		t.Fatal(err)
	}
	var tio syscall.Termios
	_, _, _ = syscall.Syscall(syscall.SYS_IOCTL, other.Fd(), syscall.TCGETS, uintptr(unsafe.Pointer(&tio)))
	tio.Iflag, tio.Oflag, tio.Lflag = 0, 0, 0
	_, _, _ = syscall.Syscall(syscall.SYS_IOCTL, other.Fd(), syscall.TCSETS, uintptr(unsafe.Pointer(&tio)))
	go e.listen()
	t.Cleanup(func() { other.Close(); e.tty.Close() })
	return e
}

func (e *fakeECU) listen() {
	in := []byte{}
	last := time.Now()
	buf := make([]byte, 4096)
	for {
		n, err := e.tty.Read(buf)
		if err != nil {
			return
		}
		// A gap ends a message, so half of one is never joined to the next.
		if time.Since(last) > 40*time.Millisecond {
			in = in[:0]
		}
		last = time.Now()
		_, _ = e.tty.Write(buf[:n])
		in = append(in, buf[:n]...)
		for {
			msg, used := unframe(in)
			if used == 0 {
				break
			}
			in = in[used:]
			if msg != nil {
				e.mu.Lock()
				e.answer(msg)
				e.mu.Unlock()
			}
		}
	}
}

// unframe takes one message, with or without addresses, off the front.
func unframe(b []byte) (msg []byte, used int) {
	if len(b) == 0 {
		return nil, 0
	}
	head, n := 1, int(b[0]&0x3f)
	if b[0]&0xc0 != 0 {
		head = 3
	}
	if n == 0 {
		if len(b) <= head {
			return nil, 0
		}
		n = int(b[head])
		head++
	}
	if len(b) < head+n+1 {
		return nil, 0
	}
	var sum byte
	for _, c := range b[:head+n] {
		sum += c
	}
	if sum != b[head+n] {
		return nil, len(b)
	}
	return append([]byte{}, b[head:head+n]...), head + n + 1
}

func (e *fakeECU) send(d ...byte) {
	out := []byte{byte(len(d))}
	if len(d) > 0x3f {
		out = []byte{0, byte(len(d))}
	}
	out = append(out, d...)
	var sum byte
	for _, c := range out {
		sum += c
	}
	_, _ = e.tty.Write(append(out, sum))
}

func (e *fakeECU) refuse(sid, why byte) { e.send(0x7f, sid, why) }

func (e *fakeECU) answer(m []byte) {
	if e.silent {
		return
	}
	if e.deafFor > 0 {
		e.deafFor--
		return
	}
	if e.kernel {
		e.asKernel(m)
		return
	}
	switch m[0] {
	case 0x81:
		out := []byte{0x83, 0xfc, 0x10, 0xc1, 0xef, 0x8f}
		var sum byte
		for _, c := range out {
			sum += c
		}
		_, _ = e.tty.Write(append(out, sum))
	case 0x1a:
		e.send(append([]byte{0x5a, m[1]}, "CF43D"...)...)
	case 0x3e:
		e.send(0x7e)
	case 0x27:
		if e.running {
			e.refuse(0x27, 0x94)
		} else if m[1] == 1 {
			e.send(0x67, 1, 0x12, 0x34, 0x56, 0x78)
		} else {
			e.send(0x67, 2)
		}
	case 0x34:
		e.payload = 0
		e.send(0x74)
	case 0x36:
		e.payload += len(m) - 4
		e.send(0x76)
	case 0x37:
		e.send(0x77)
	case 0xbf:
		e.send(0xff)
		e.kernel = m[1] == 1
	case 0x82:
		e.send(0xc2)
	default:
		e.refuse(m[0], 0x11)
	}
}

func crc(b []byte) uint16 {
	var c uint16
	for _, v := range b {
		c ^= uint16(v)
		for range 8 {
			if c&1 != 0 {
				c = c>>1 ^ 0xbaad
			} else {
				c >>= 1
			}
		}
	}
	return c
}

func (e *fakeECU) asKernel(m []byte) {
	switch m[0] {
	case 0x81:
		e.open = false
		e.send(0xc1, 0x67, 0x8f)
	case 0x1a:
		e.send(append([]byte{0x5a}, "npkern-test 7058"...)...)
	case 0x3e:
		e.send(0x7e)
	case 0xbd:
		n, at := 32*int(binary.BigEndian.Uint16(m[2:])), 32*int(binary.BigEndian.Uint16(m[4:]))
		for ; n > 0; n, at = n-32, at+32 {
			e.send(append([]byte{0xfd}, e.rom[at:at+32]...)...)
		}
	case 0xbe:
		if m[1] != 3 {
			e.refuse(0xbe, 0x12)
			return
		}
		at := 256 * int(binary.BigEndian.Uint16(m[2:]))
		for k := range 4 {
			if crc(e.rom[at+256*k:at+256*k+256]) != binary.BigEndian.Uint16(m[4+2*k:]) {
				e.refuse(0xbe, 0x77)
				return
			}
		}
		e.send(0xfe)
	case 0x34:
		e.send(0x74)
	case 0xbc:
		e.flash(m)
	case 0x11:
		e.send(0x51)
		e.kernel, e.open = false, false
		e.resets++
	case 0x82:
		e.send(0xc2)
	default:
		e.refuse(m[0], 0x11)
	}
}

func (e *fakeECU) flash(m []byte) {
	switch m[1] {
	case 0x55:
		e.open = true
	case 1:
		if e.open {
			b := e.blocks[m[2]]
			for i := range b[1] {
				e.rom[b[0]+i] = 0xff
			}
			e.erases++
		}
	case 2:
		e.writes++
		if e.quietAt != 0 && e.writes == e.quietAt {
			e.silent = true
			return
		}
		at := int(m[2])<<16 | int(m[3])<<8 | int(m[4])
		if e.open {
			copy(e.rom[at:], m[5:133])
			if e.writes == e.badByteAt {
				e.rom[at+7] ^= 0x10
			}
		}
	}
	e.send(0xfc)
}
