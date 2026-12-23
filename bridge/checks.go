// SPDX-License-Identifier: GPL-3.0-or-later

package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"slices"
)

// Device is an ECU processor nisprog can read and write.
type Device struct {
	Name   string `json:"id"`    // what nisprog calls it
	Label  string `json:"label"` // what the person sees
	Kernel string `json:"-"`     // the npkern build for it
	Size   int    `json:"size"`  // bytes of ROM
	Boot   int    `json:"-"`     // the first erase block: reset vectors and boot code
}

var devices = []Device{
	{"7058", "SH7058, 1 MB (2005 and later 350Z)", "npk_SH7058.bin", 1024 * 1024, 0x1000},
	{"7055", "SH7055, 512 KB (2003 to 2004 350Z)", "npk_SH7055_35.bin", 512 * 1024, 0x1000},
	{"7055-18", "SH7055, 512 KB, later 0.18 µm chip", "npk_SH7055_18.bin", 512 * 1024, 0x1000},
}

func deviceByName(name string) *Device {
	for i := range devices {
		if devices[i].Name == name {
			return &devices[i]
		}
	}
	return nil
}

func words(rom []byte, each func(at int, w uint32)) {
	for i := 0; i+4 <= len(rom); i += 4 {
		each(i, binary.BigEndian.Uint32(rom[i:]))
	}
}

// findChecksum finds where a ROM keeps its whole-file sum and exclusive-or. With every word
// counted, those two included, the exclusive-or comes to the stored sum, and the stored
// exclusive-or is the total less twice the stored sum. ok only if both stand exactly once.
func findChecksum(rom []byte) (sumAt, xorAt int, ok bool) {
	var total, x uint32
	words(rom, func(_ int, w uint32) { total += w; x ^= w })
	sum, xor := x, total-2*x
	ns, nx := 0, 0
	words(rom, func(at int, w uint32) {
		if w == sum {
			sumAt = at
			ns++
		}
		if w == xor {
			xorAt = at
			nx++
		}
	})
	return sumAt, xorAt, ns == 1 && nx == 1 && sumAt != xorAt
}

// block is a part of the ROM with a sum and exclusive-or of its own, kept outside it.
type block struct{ from, to, sumAt, xorAt int }

// findBlocks finds such parts. The ROM holds the block's first and last address side by side,
// so every pair of neighbouring words that could be one is tried: it is one if the sum and
// the exclusive-or of what lies between both stand somewhere outside it. Where a block ends
// is not always on a word, so the word the last address is in, and the next, are both tried.
func findBlocks(rom []byte) (list []block, clear bool) {
	n := len(rom) / 4
	sums, xors := make([]uint32, n+1), make([]uint32, n+1)
	at := make(map[uint32][]int, n)
	words(rom, func(o int, w uint32) {
		k := o / 4
		sums[k+1], xors[k+1] = sums[k]+w, xors[k]^w
		at[w] = append(at[w], o)
	})
	outside := func(w uint32, from, to int) (one, count int) {
		for _, o := range at[w] {
			if o < from || o >= to {
				one = o
				count++
			}
		}
		return
	}
	clear = true
	seen := map[block]bool{}
	for k := 0; k+1 < n; k++ {
		a, b := int(binary.BigEndian.Uint32(rom[4*k:])), int(binary.BigEndian.Uint32(rom[4*k+4:]))
		if a%4 != 0 || b >= len(rom) || b-a < 0x1000 {
			continue
		}
		for _, end := range []int{b/4 + 1, (b + 1) / 4, (b+1)/4 + 1} {
			if end > n {
				continue
			}
			sum, xor := sums[end]-sums[a/4], xors[end]^xors[a/4]
			s, ns := outside(sum, a, 4*end)
			x, nx := outside(xor, a, 4*end)
			if ns == 0 || nx == 0 || sum == 0 || sum == xor {
				continue
			}
			f := block{a, 4 * end, s, x}
			if ns > 1 || nx > 1 {
				clear = false
			} else if !seen[f] {
				seen[f] = true
				list = append(list, f)
			}
			break
		}
	}
	return list, clear
}

// seals is every checksum of a ROM: the blocks' and the whole file's.
type seals struct {
	blocks       []block
	sumAt, xorAt int
}

func findSeals(rom []byte) (*seals, error) {
	s, x, ok := findChecksum(rom)
	if !ok {
		return nil, fmt.Errorf("the whole-file checksum in the ECU's own file could not be found, so a tuned file's cannot be made right, and an ECU does not start on a wrong one")
	}
	blocks, clear := findBlocks(rom)
	if !clear || len(blocks) == 0 {
		return nil, fmt.Errorf("the second checksum in the ECU's own file could not be found, so a tuned file's cannot be made right, and an ECU may not start on a wrong one")
	}
	return &seals{blocks, s, x}, nil
}

// put makes every checksum right, the blocks' first because the whole file's covers them.
func (c *seals) put(rom []byte) {
	for _, b := range c.blocks {
		var sum, xor uint32
		words(rom[b.from:b.to], func(_ int, w uint32) { sum += w; xor ^= w })
		binary.BigEndian.PutUint32(rom[b.sumAt:], sum)
		binary.BigEndian.PutUint32(rom[b.xorAt:], xor)
	}
	var sum, xor uint32
	words(rom, func(at int, w uint32) {
		if at != c.sumAt && at != c.xorAt {
			sum += w
			xor ^= w
		}
	})
	binary.BigEndian.PutUint32(rom[c.sumAt:], sum)
	binary.BigEndian.PutUint32(rom[c.xorAt:], xor)
}

// checksumHolds says whether the whole-file sum and exclusive-or at those places are right.
func checksumHolds(rom []byte, sumAt, xorAt int) bool {
	var sum, xor uint32
	words(rom, func(at int, w uint32) {
		if at != sumAt && at != xorAt {
			sum += w
			xor ^= w
		}
	})
	return binary.BigEndian.Uint32(rom[sumAt:]) == sum && binary.BigEndian.Uint32(rom[xorAt:]) == xor
}

// looksRead says why a dump cannot be a whole ROM, or nil. A smaller chip read as a larger
// one gives blank or repeated memory above its end.
func looksRead(rom []byte, d *Device) error {
	if len(rom) != d.Size {
		return fmt.Errorf("the ECU gave %d bytes, not %d", len(rom), d.Size)
	}
	half := d.Size / 2
	same, blank := true, true
	for i := 0; i < half; i++ {
		same = same && rom[i] == rom[half+i]
		blank = blank && (rom[half+i] == 0xff || rom[half+i] == 0)
	}
	if same || blank {
		return fmt.Errorf("the upper half of what was read is blank or a copy of the lower half, so this ECU has a smaller chip than the one chosen")
	}
	return nil
}

// checkTune compares a tuned file with what the ECU holds, refuses any this program should
// not write, and returns the file to write, with every checksum right, and how many bytes of
// it differ.
func checkTune(original, tuned []byte, d *Device) ([]byte, int, error) {
	if len(tuned) != d.Size || len(original) != d.Size {
		return nil, 0, fmt.Errorf("the file is %d bytes and this ECU holds %d: it is not this ECU's file", len(tuned), d.Size)
	}
	c, err := findSeals(original)
	if err != nil {
		return nil, 0, err
	}
	changed := differ(original, tuned)
	if changed == 0 {
		return nil, 0, fmt.Errorf("the file is the same as what the ECU already holds")
	}
	// A tune changes tables. More than this is another car's file or a damaged one.
	if changed > d.Size/10 {
		return nil, 0, fmt.Errorf("%d bytes differ from what the ECU holds, far more than a tune changes. This looks like another car's file", changed)
	}
	// A whole-file checksum that is wrong as it came means a damaged file or an unfinished one.
	if !checksumHolds(tuned, c.sumAt, c.xorAt) {
		return nil, 0, fmt.Errorf("the tuned file's checksum is wrong, so it is damaged or unfinished. Save it again from the app that made it")
	}
	out := bytes.Clone(tuned)
	c.put(out)
	// The proof: the places found in the original must be found again in what will be written.
	again, err := findSeals(out)
	if err != nil || again.sumAt != c.sumAt || again.xorAt != c.xorAt || !slices.Equal(again.blocks, c.blocks) {
		return nil, 0, fmt.Errorf("the tuned file's checksums could not all be made right at once, so it is not written")
	}
	for i := range d.Boot {
		if out[i] != original[i] {
			return nil, 0, fmt.Errorf("the file changes the ECU's boot code (byte 0x%X). A mistake there cannot be put right over the OBD port, so it is not written", i)
		}
	}
	return out, differ(original, out), nil
}

func differ(a, b []byte) (n int) {
	for i := range a {
		if a[i] != b[i] {
			n++
		}
	}
	return n
}
