# maf: a real air meter

**There before:** `mafErrorFactor` (0.90 intake × 0.92 turbo) times one scalar, plus `mafTrim`. The interrupted agent left research and a design, no code. Built from that design; no page fetched again.

## Built (branch wip/maf)
- `src/sim/ecu/mafSensor.js`: hot wire in a housing, true g/s to volts (Hz on GM) by the part's own curve, flat past its ceiling; meters for each engine; flow-profile skew of a bolt-on intake; air counted twice on long cams.
- `airflow.mafCurve`: ECU curve, 64 points × 0.08 V (61 in Hz on GM). `null` = factory meter's own curve. `mafScalar` moves the whole curve; `mafTrim` kept.
- `mafEvents.js`: log entries `mafsat` (out of range: rescaling cannot fix it, names the bigger meter or Speed-density), `mafcurve` (another meter's curve, or the volts range that is off), `mafrev`, `mafdirty`. The uniform error keeps the old `maf` entry.
- `mafLearn.js`: corrects the curve by volts from the pull and LIVE log.
- Faults: dirty wire (reads low), open/short (P0103/P0102, falls back to speed-density).
- Reversion uses the engine's own gas exchange (`backflowShare`, fitted cam less factory cam) in a small cache of its own, so the breathing cache is untouched.

**Player sees:** BUILD › INDUCTION "Air meter (MAF)" picker with a "Load this meter's curve" button; TUNE › SENSORS MAF curve and "Correct the curve from logs"; MAF signal in LIVE's log and the pull CSV; a guide step and safe base map that name a meter too small. A turbo VQ35DE at 14 psi pegs its meter from 6000 RPM; the guided player fits the 3.0 in tube, loads the curve and finishes clean.

**Sources opened (by the first agent):** github.com/DeeEmm/DIY-Flow-Bench/discussions/138 (Bosch 0 280 218 067, 82 mm: 1805 kg/h at 4.98 V); lt1swap.com/inj_maf.htm (LS1 439.2, truck 453.7, LS6 470.8 g/s at 12 kHz); motoiq.com VQ35 Vortech p.10 (stock MAF maxed at 340 whp, 5000 rpm); Nistune forum p=22049, 26017 (5.12 V ceiling, area rule); s4wiki.com Mass_air_flow (area rule).

**ESTIMATES:** Hitachi King's-law fit (320 g/s at 5.12 V) and 66 mm bore, idle volts (search snippets only); every other factory meter's size (1.35 × one filling at redline, or its boost); HR/VHR as two 350Z meters; LS6 85 mm bore; GM curve shape between points; reversion reach (12%, fading with rpm); profile exponents (textbook, from memory); dirty wire 12%.

## Still not like a real car
- Only GM and one Bosch curve are real. The 350Z's own curve is a fit, not Nissan's table.
- Engines that use no MAF (Hemi, N54, JDM 2JZ) are given one.
- No drop-in part numbers, prices, R35/UpRev GT MAF, blow-through or bad-placement scatter, or sensor lag.
- Default strategy still mixes VE and MAF; a real Nissan is MAF only (selectable here).
- Correct the curve on the mixed strategy uses the simulator's knowledge of the meter's share, as Correct VE does. A real wideband cannot split them.
- Reversion size is a guess, ignores cam phasing, and is nil with a turbo. An engine of the player's own has no factory cam to compare with, so never shows it.
- A dead MAF does not cap revs as Nissan's fail-safe is said to (unverified).
- Career and challenge cars keep the old ideal meter: the shop sells none.

