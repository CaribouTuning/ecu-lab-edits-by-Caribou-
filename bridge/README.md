# Garage Bridge

A small program that reads and writes Nissan and Infiniti engine computers over a USB K-line
(KKL) cable, for an app running in the browser. fenugrec's
[nisprog](https://github.com/fenugrec/nisprog) and [npkern](https://github.com/fenugrec/npkern)
do the work on the wire; the bridge carries them, drives them and refuses what should not be
written.

GPL-3.0-or-later, and a separate program from any app that talks to it. See `SOURCE.txt`.

**It has not been run on a real car yet.** It is tested with the real nisprog against a
simulated ECU, on Linux. The simulated ECU does not check the unlock key or run the kernel.

## What it does

1. **Read.** Connects, starts npkern in the ECU's memory, copies the whole ROM, has the ECU
   confirm the copy by checksums of every 256 bytes, and saves a read-only backup in
   `ECU backups` in your home folder. The ECU's flash is not written.
2. **Write.** Only after a read in the same session. Erases and writes only the blocks that
   changed, then has the ECU confirm the whole ROM.
3. **If a write stops part way**, the ECU keeps listening as long as the ignition stays on.
   Write again, or put the backup back. This also works after the program or the laptop was
   restarted.

It refuses a file of the wrong size, one that changes the boot code (the first 4 KB), one with
a wrong whole-file checksum, and one where more than a tenth of the bytes changed.

**Checksums.** These ECUs keep a sum and exclusive-or of the whole file and another pair of one
block of it. The bridge finds both in the car's own original, puts both right in what it
writes, and does not write if either cannot be found and proved. That leaves out files with
other kinds, such as many from 2007 on.

## Use

Start it, type the code it shows into the app, and leave its window open. It listens on
127.0.0.1:8347 and answers only requests that carry the code.

## Build

```bash
./build.sh            # for this computer
./build.sh windows    # dist/GarageBridge.exe, on Linux with mingw-w64
```

## Test

```bash
NISPROG=/path/to/nisprog go test .    # Linux: about two minutes
NISROM=/path/to/nisrom go test -run Nisrom .    # nissutils' checker agrees on checksums
```

## Requests

All need the header `x-bridge-code`. Jobs answer at once; poll `/status`.

| Request | What it does |
| --- | --- |
| `GET /status` | version, serial ports, chips, and the session: phase, message, progress, error, log |
| `POST /read` `{port, device}` | read, check and back up |
| `GET /rom` | what the ECU holds |
| `GET /original` | what it held when it was read |
| `POST /write` (the file) | check the file, write it, confirm it |
| `POST /restore` | put back what the ECU held when it was read |
| `POST /finish` | restart the ECU and let go of the cable; `?force=yes` after an unfinished write |
