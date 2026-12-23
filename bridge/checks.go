// SPDX-License-Identifier: GPL-3.0-or-later

package main

import (
	"encoding/binary"
	"fmt"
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

// checksumHolds says whether the sum and exclusive-or stored at those places are right.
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

// checkTune compares a tuned file with what the ECU holds and refuses any this program
// should not write. It returns how many bytes differ.
func checkTune(original, tuned []byte, d *Device) (int, error) {
	if len(tuned) != d.Size || len(original) != d.Size {
		return 0, fmt.Errorf("the file is %d bytes and this ECU holds %d: it is not this ECU's file", len(tuned), d.Size)
	}
	changed := 0
	for i := range tuned {
		if tuned[i] != original[i] {
			if i < d.Boot {
				return 0, fmt.Errorf("the file changes the ECU's boot code (byte 0x%X). A mistake there cannot be put right over the OBD port, so it is not written", i)
			}
			changed++
		}
	}
	if changed == 0 {
		return 0, fmt.Errorf("the file is the same as what the ECU already holds")
	}
	// A tune changes tables. More than this is another car's file or a damaged one.
	if changed > d.Size/10 {
		return 0, fmt.Errorf("%d bytes differ from what the ECU holds, far more than a tune changes. This looks like another car's file", changed)
	}
	sumAt, xorAt, ok := findChecksum(original)
	if !ok {
		return 0, fmt.Errorf("the checksum in the ECU's own file could not be found, so the tuned file's cannot be checked, and an ECU does not start on a wrong one")
	}
	if !checksumHolds(tuned, sumAt, xorAt) {
		return 0, fmt.Errorf("the tuned file's checksum is wrong, and the ECU would not start on it. Save it again from the app that made it")
	}
	return changed, nil
}
