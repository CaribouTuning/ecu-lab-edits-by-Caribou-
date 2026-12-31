# hpfp: the high-pressure fuel pump on direct-injected engines (branch wip/hpfp)

**Before.** A direct-injected engine was held only by its injectors and the pump in the tank. No recovered work existed; all of this is new.

**Built.** `src/sim/ecu/highPressurePump.js`:
- Cam-driven pump: plunger area x lift x lobes x cam speed. Volumetric efficiency falls with rail pressure (squeezed fuel, leak) and rises with speed.
- Rail target 40 bar at idle to 150-350 bar at full throttle, by manifold pressure (not rpm).
- When demand passes supply, the rail falls to where the two meet. The ECU lengthens the pulse until a 300 degree crank window is used up; then it goes lean. That window is also the injectors' own limit.
- A factory pump for all 11 direct-injected presets; a sized estimate for other direct engines.

**What a player sees.**
- BUILD > Fuel System: pump size, and two bigger plungers (+38%, +80%). A port kit relieves the pump, because the rail feeds only the direct injectors.
- Dyno point: rail / target, pump load %, injector crank degrees. LIVE: three new log channels, and P0087.
- Pull log `hprail`: names this pump, not the VE table or the tank pump. Fix: upgraded pump, port kit, less ethanol or less boost. Lean protection's fix text agrees.
- Under 50% of target the fuel pressure protection takes boost out.

**Example.** B58 M0, 18 psi, E85, protections off: 115-129% of the pump from 1500 to 5000 rpm (rail under 35 bar, lambda 1.08-1.15), clear by 6500. The +38% pump or a port kit clears it.

**Sources opened.**
- navardituned.com/wiki/b58/fuel: B58 9.0 mm (later 10.0) x 4.998 mm x 3 lobes, 0.954 / 1.178 cc; 200 / 350 bar; 12 mm pump 178%
- bosch.co.jp GS-Datenblatt HDP5: 1.12 cc, at least 85% (evo 90%), 200 bar
- 034motorsport.com EA888 Gen 3 pump: 9.92 mm, 231 mm3 a stroke, 200 bar, +38.6%
- blackforestindustries.com APR pump: "four point cam lobe"
- importimageracing.com IAG/Nostrum FA20DIT: 1.57 cc, +37%, 150 bar
- performancebyie.com 4.0T: two pumps, over 2,900 psi, +38.58%; shopdap.com 034 kit: 9.98 mm
- NHTSA MC-10127901 (Audi DAZA): three lobes, 250 bar, 95% FSI at heavy load
- BMW ST055 (archive.org host): N54 three plungers, 50-200 bar
- zacmotorsport.com M177: two pumps, about +80%; Wikipedia M177: 100-200 bar; renntechmercedes.com: +37%
- hpacademy.com webinar 157: window 300-320 degrees, 60 BTDC, 7 ms at 7000
- precisionraceworks.com, stanadyne.com: B58 injector g/s; kfz-dietrich.com: 35 bar idle
- bmwtuning.co, spoolstreet.com, rennlist.com: tuners' limits. HP Academy forum: FA20 four lobes

**ESTIMATES.** Pump size for N54 (back-solved from tuners' 500 whp), 9A2 (from a 648 hp E85 tune), RS 3, 4.0 TFSI stroke, M177 plunger, FA20D, and any other engine (0.45 cc/L). 9A2 and FA20D rail pressure. Bulk modulus, dead volume, leak. Injector flow for everything but the B58. The 50% trip point.

**Still NOT like a real car.**
- Pump sizes are measured for only 4 of 11 presets (B58s, EA888s) and derived for the FA20DIT. The other six could be 20-30% out, so their wall is a guess.
- The rail moves instantly: no rail volume, no crash and recovery over cycles.
- A lost rail costs only flow: no poor atomisation, soot or misfire at 20 bar.
- No rail target table in TUNE (it needs per-engine defaults and save repair); no spill-valve calibration, pump wear or cam-lobe stress from a bigger plunger.
- Logged pulse and duty are still on the app's port-style scale, about twice a real direct injector's ms.
- Base pressure on BUILD still changes direct injector flow. It should not.
- D-4S and the RS 3's port injectors are not modelled.
- Every in-tank pump defaults to 190 L/h (Navardi lists 310 for the B58), so on E85 the tank pump can hit first.

**Numbers moved.** Stock: none (table under Tests). Modified direct engines: E85 or high boost now runs out where it did not, and injectors run out at about 82% duty, not 90%.

(Cut off before the results were written. Treat as not verified: run the tests again.)

**Wording for docs/accuracy.md.** Item 18 is now wrong; replace with: "The high-pressure pump on a direct-injected engine is modelled, but its size is published for only the B58s and EA888s here and worked out from a replacement's figures for the FA20DIT; the other six are estimates. The rail responds at once, and low rail pressure costs flow only, not spray quality." In item 17, "(no high-pressure pump)" goes: the kit runs off the tank pump, the direct set off the rail.

**Merge notes.** Small hooks in: point.js (`evaluatePoint` direct bank, `bfs`, `meterBank` maxOpenMs, new `wantedG`), strategy.js (hpTrip, one `else if` after lean protection, ctx), liveEcu.js (3 channels, one protection, log rows), ecuEvents.js (rail block, `boostCutLean`, dutyprot text), sweep.js (`fuel` entry text, `deliveryFix`), advisors.js (`missedMixCause` 'hpfp'), veLearn.js, context.js, index.js, faultCodes.js, fixOrder.js, safeBaseMap.js, FuelSystemScreen, DataScreen, LiveEcuPanel, world/teardown/parts.js (one line). ecuHardware.js, calibration.js, presets.js and InjectorsScreen are untouched. "inj" agent: TUNE > INJECTORS may still advise 80-85% duty; direct engines need 70-75%. New save field `build.fuelSystem.hpfp`; absent means stock.
