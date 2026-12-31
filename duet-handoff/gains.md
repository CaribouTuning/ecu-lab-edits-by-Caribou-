# What a tune alone gains, and what the stock calibration does: 25 factory engines (DATA agent)

How to read this
- whp/wtq unless marked. "n/s" = the page does not say. A percentage is always against the stock car.
- Target bands: stock hardware, stock calibration on the maker's fuel as the baseline (87 for the GM trucks, 91 for the rest, so a negative number on 87 is the loss from the cheaper fuel after a retune). They are MY reading of the evidence, set below vendor numbers. "estimate" in a note means no measurement was found for that fuel.
- Kinds: SAME-DYNO/SAME-CAR (before and after), MAG (magazine or tech article), FORUM (owner numbers), TUNER (someone selling the tune: optimistic).
- Every URL below was opened yes (none is snippet-only). It was read through a fetch tool that summarises text; figures that exist only inside a picture of a dyno sheet were not visible. Nobody has checked these numbers by eye on the original sheet.
- Dyno brands differ by 10-15%. Compare percentages, never absolute whp across rows.

## The short answer for the recalibration
1. The owner is right that zero is wrong, but the honest naturally aspirated number is small: about +3 to 5% peak on 91/93 (7-12 whp on a 350Z), a little more in the midrange. Anything above ~7% on a stock NA car on pump petrol is a sim error the other way.
2. On NA engines the gain comes mostly from mixture (stock 10.5-11.9 at the top, tuned 12.5-13.0) and cam timing, only a little from spark. Measured: LS1 +2 deg = 0 hp; FA20D +4 deg = ~2 whp; Rev-Up +9 whp from AFR alone. So near best timing the torque curve must be FLAT: 2-4 deg of spark is worth about 0-1.5%.
3. Factory spark is NOT sitting on the knock edge everywhere. VQ35DE: 20.7-21 deg at 4500 and 5500 against 23-27 around it, and 28 to 30 at 6500 on 93 was fine. But room is not universal: the 392 on 93 gave back every degree, an N54 on 91 is already pulling 1-7 deg above 5000, and a near-stock C5 found detonation and no power.
4. On turbo engines the gain is boost, with LESS spark. B58: 10.5 psi/17.5 deg stock against 17 psi/10-12 deg tuned. EJ25: +6.5 psi cost 8-10 deg. Torque gains (+20 to 40%) are bigger than power gains (+12 to 30%), because small turbos run out at the top.
5. Fuel alone does little on most stock cars: one M177 gained 3 whp going from 91 to E25-30 (whether its file was changed is not stated). 93 over 87 on stock cars: +2.8% Miata, +2.1% Audi 1.8T, +1.6% Mustang GT, +0.2% Escalade 6.2 (AAA, https://newsroom.aaa.com/wp-content/uploads/2019/06/Premium-Fuel-Phase-II-Research-Report-FINAL-2.pdf).
6. Repeatability: a stock FA20DIT ranged 217-243 whp pull to pull on one dyno (https://dsportmag.com/?p=29573). Gains under ~3% are inside real-world noise.

## Summary of target bands, peak whp gain %
| Engine | 87 | 91 | 93 | E85 / blend | Torque on 93 | Confidence on 93 |
|---|---|---|---|---|---|---|
| vq35de | -2 to 1 | 2 to 4 | 3 to 5 | 3 to 7 | 3 to 6 | medium |
| vq35de-revup | -2 to 1 | 2 to 5 | 3 to 6 | 4 to 8 | 4 to 8 | medium |
| vq35hr | -2 to 1 | 2 to 4 | 3 to 5 | 4 to 8 | 2 to 5 | high |
| vq37vhr | -2 to 1 | 1 to 3 | 1 to 5 | 2 to 6 | 1 to 5 | medium |
| n54 | - | 15 to 26 | 22 to 31 | 28 to 42 | 30 to 40 | medium |
| b58-m0 | - | 12 to 20 | 15 to 31 | 20 to 35 | 20 to 32 | medium |
| b58-m1 | - | 7 to 14 | 10 to 19 | 14 to 26 | 14 to 25 | low |
| ea888-gti | - | 14 to 25 | 18 to 32 | 22 to 38 | 15 to 30 | medium |
| ea888-r | - | 7 to 13 | 12 to 19 | 14 to 24 | 20 to 29 | medium |
| fa20dit | - | 3 to 10 | 5 to 14 | 12 to 22 | 7 to 14 | medium |
| ej257 | - | 3 to 11 | 6 to 15 | 12 to 22 | 6 to 18 | medium |
| 9a2-carrera | - | 13 to 18 | 15 to 20 | 20 to 28 | 28 to 38 | high |
| audi-25-tfsi | - | 9 to 17 | 12 to 21 | 18 to 30 | 17 to 28 | low |
| audi-40-tfsi | - | 7 to 15 | 14 to 26 | 18 to 32 | 24 to 45 | medium |
| m177 | - | 8 to 13 | 12 to 15 | 15 to 24 | 15 to 25 | medium |
| rb26dett | - | 5 to 12 | 9 to 18 | 12 to 22 | 9 to 18 | low |
| 2jz-gte | - | 5 to 12 | 8 to 17 | 12 to 22 | 8 to 18 | low |
| ls1 | -3 to 0 | 1 to 4 | 1 to 5 | 3 to 7 | 1 to 4 | medium |
| ls6 | - | 1 to 3 | 1 to 4 | 3 to 7 | 1 to 4 | medium |
| lq4 | 1 to 4 | 2 to 6 | 2 to 7 | 3 to 8 | 2 to 7 | low |
| lm7 | 2 to 4 | 3 to 5 | 3 to 6 | 4 to 8 | 4 to 6 | medium |
| lr4 | 2 to 4 | 3 to 5 | 3 to 6 | 4 to 8 | 2 to 5 | low |
| hemi-392 | -5 to -1 | 1 to 4 | 2 to 5 | 4 to 8 | 2 to 4 | medium |
| fa20d | - | 3 to 6 | 4 to 7 | 10 to 18 | 3 to 6 | medium |
| m156 | - | 2 to 5 | 3 to 6 | 4 to 9 | 2 to 5 | medium |

E85 and 87 columns are mostly estimates (see each section). For turbo engines "E85" means an E25-E40 blend, which is all the stock fuel system usually carries; for port-injected NA engines on stock injectors expect the pump or injectors to run out on straight E85. A dash is not zero: it means premium-only engine and no data found.

Octane the maker specifies: only confirmed on opened pages for the S6 (91) and the 5.7 Hemi (89 recommended, 87 acceptable: https://jalopnik.com/2022202/do-modern-hemi-engines-need-premium-gas/, not the 6.4). From general knowledge, NOT looked up: 91 premium for the VQs, BMWs, VW R, LS1/LS6, Subarus, Porsche, Audis, AMGs and 6.4 Hemi; 87 regular for LM7, LR4, LQ4; 100 RON in Japan for the RB26. Check before showing it to a player.


## vq35de: Nissan VQ35DE, 2003-05 350Z, 287 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 232/226 average | - | - | FORUM, one tuner's average of cars, Dynojet SAE. Others: 236/228 (04) | https://my350z.com/forum/2003-2009-nissan-350z/175222-how-much-does-a-base-z-put-down-on-a-dynojet-2.html | yes |
| n/s | stock, no figure in text | - | +7 hp peak at 6200, +12 at 5200 (about 3% and 5%) | SAME-DYNO, bone stock Track car, ECU flash only, Dynojet. The best match to "tune only" | https://my350z.com/forum/engine-and-drivetrain/31098-technosquare-ecu-dynojet-results.html | yes |
| n/s | 254/239 | 262/252 | +8/+13 (3.1%/5.4%) | SAME-CAR, reflash step on a bolt-on car | https://my350z.com/forum/engine-and-drivetrain/88359-my-technosquare-dyno-results.html | yes |
| n/s | 238/228 | 249/236 | +11/+8 (4.6%/3.5%) | SAME-DYNO Mustang, bolt-on car that had gone lean | https://my350z.com/forum/tuning/569402-uprev-d-an-n-a-04-and-got-11hp-more-printthread.html | yes |
| n/s | 246/226 | - | under 10 hp peak, 13-16 lb-ft at 2600-4000 | FORUM, bolt-ons + UpRev | https://my350z.com/forum/engine-and-drivetrain/327798-dyno-rusults-from-uprev-osiris-tune.html | yes |
| n/s | - | - | "around 40 whp, 25 lb-ft" - NOT tune-only evidence: car has cams, headers, manifold, was 15:1 lean, limiter raised 6600 to 7100 | MAG | https://motoiq.com/project-350z-ecu-tuning-with-church-automotive-and-uprev/3/ | yes |

Stock calibration and tuned values:
- Stock spark at WOT, 350Z, average of six runs, ~70F day (deg): 2500 23.4, 3000 25.3, 3500 24.3, 4000 24.0, 4500 21.0, 5000 23.0, 5500 20.7, 5750 21.2, 6000 21.8, 6250 23.8, 6500 26.0, 7000 27.0. ECU can add up to ~2 deg with cool intake air. https://my350z.com/forum/forced-induction/188052-fyi-stock-timing.html (opened; the thread says "stock timing", a second thread by the same source says it is NA and WOT: https://my350z.com/forum/tuning/202377-stock-ecu-timing-at-wot.html)
- A second owner reads ~24 at WOT, ~26 above 6000; a SnapOn scan peaks at 28, once 30 (same thread).
- A third car on 93: 28 deg stock at 6513 rpm, raised to 30. So the factory curve is NOT on a cliff at the top. https://my350z.com/forum/tuning/239830-cipher-analyzing-a-f-and-timing-thru-2nd-and-3rd-gear.html
- Stock WOT AFR is disputed: Technosquare measured 10.5:1 near the limiter and rich above 5000, targeted 12.5; AAM says lean; an owner says the ECU aims at ~13. https://my350z.com/forum/engine-and-drivetrain/146869-ecu-relash-ts-says-350zs-run-rich-aam-says-lean-which-is-it.html . Bolt-on cars drift lean (13.5-15+).
- Tuner AFR target 12.8 midrange, ~13.0 top: https://motoiq.com/project-350z-ecu-tuning-with-church-automotive-and-uprev

**Target band, tune only:** Peak +2 to 4% on 91 and +3 to 5% on 93 (7-12 whp), with a bigger +4 to 6% bump at 2600-5200. Medium. By fuel: 87 -2 to 1% hp, -2 to 1% tq (low, estimate: retuned for 87, against stock on 91); 91 2 to 4% hp, 2 to 6% tq (medium); 93 3 to 5% hp, 3 to 6% tq (medium); E85 3 to 7% hp, 3 to 8% tq (low, estimate; port injectors limit it).

## vq35de-revup: Nissan VQ35DE Rev-Up, 300 hp (also 298 hp G35 6MT)

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 280 | 296 @6291 | +16 (5.7%), +22 lb-ft at 3600 | SAME-DYNO, Dynapack hub. Light bolt-ons (hi-flow cats, exhaust, spacer), not stock. AFR alone gave +9, then cams, then spark | https://my350z.com/forum/tuning/580747-2006-350z-before-and-after-tune.html | yes |
| n/s | ~245 (typical stock claim) | 275 | not usable: baseline is a guess, mods unclear; another owner there reports +16 | FORUM | https://g35driver.com/forums/tuner-dyno/461666-06-6mt-uprev-tune-n-goodness-2.html | yes |
| n/s | - | - | +9/+8 peak, +12-15 in many areas, +20 above 6700 | TUNER, headers/manifold/exhaust car | https://blog.specialtyz.com/?p=37 | yes |

Stock calibration and tuned values:
- Stock-ish 06 WOT AFR trace: ~13 at the start, ~11, ~12.5, ~11.5 at the top. https://my350z.com/forum/engine-and-drivetrain/159732-baseline-dyno-06-z-2.html
- Exhaust cam control is why it gains more than the 287 hp engine, per the tuner: https://motoiq.com/project-350z-ecu-tuning-with-church-automotive-and-uprev
- No Rev-Up spark log found.

**Target band, tune only:** +3 to 6% on 93, up to +8% torque near 3600 from cam timing. Medium (no truly stock Rev-Up sheet found). By fuel: 87 -2 to 1% hp, -2 to 1% tq (low, estimate: retuned for 87, against stock on 91); 91 2 to 5% hp, 3 to 7% tq (medium); 93 3 to 6% hp, 4 to 8% tq (medium); E85 4 to 8% hp, 4 to 9% tq (low, estimate).

## vq35hr: Nissan VQ35HR, 306 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 269 | - | - | FORUM, bone stock, Dynojet | https://my350z.com/forum/engine-and-drivetrain/482352-bone-stock-07-350z-vq35hr-meets-the-dynojet.html | yes |
| n/s | 261 | ~269-271 | +5 at 2500-5000, +8-10 above (3-4%) | SAME-CAR, stock but for drop-in filters, Dynojet | https://my350z.com/forum/vq35hr/426962-uprev-tune-on-exhaust-only-hr-20whp.html | yes |
| n/s | 271 (exhaust, stock map) | 283/251 | +12 (4.4%) | SAME-DYNO Dynapack. Headline "20 whp" includes the exhaust | https://my350z.com/forum/vq35hr/426962-uprev-tune-on-exhaust-only-hr-20whp.html | yes |
| n/s | 248 | 265.9 | +18 (7%) | SAME-DYNO Dyno Dynamics, cat-back + filters | https://my350z.com/forum/engine-and-drivetrain/518523-up-rev-tune-with-dyno-results-2007-350z.html | yes |
| n/s | ~266 | ~275 | almost +10 (3.6%) | FORUM Dynojet, test pipes + cat-back | https://my350z.com/forum/vq35hr/465703-uprev-dyno-tune-07-350z.html | yes |

Stock calibration and tuned values:
- No HR spark log and no page stating its WOT throttle closing was found: treat the throttle-closing story as unproven for the HR. The owner reporting ~+40 whp near 7250 rpm is the only hint of a top-end limit.

**Target band, tune only:** +3 to 5% on 93 (8-12 whp), more past the stock peak. High: one near-stock car and three bolt-on cars agree. By fuel: 87 -2 to 1% hp, -2 to 1% tq (low, estimate: retuned for 87, against stock on 91); 91 2 to 4% hp, 2 to 4% tq (medium); 93 3 to 5% hp, 2 to 5% tq (high); E85 4 to 8% hp, 4 to 8% tq (low, estimate).

## vq37vhr: Nissan VQ37VHR, 332 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 97 RON (~92-93) | 321 bhp | 335 bhp | +14 (4.4%), mostly above 4500; cams/VVEL +10 bhp/+30 lb-ft near 2000 | TUNER (software maker), "fully stock" car, crank | https://ecutek.atlassian.net/wiki/spaces/SUPPORT/pages/7143430/370Z+ProECU+Tuning+Guide | yes |
| premium | 303/254 | 306/256 | +3 (1%), best +6 @6850, +11 lb-ft @1850 | TUNER, G37 header on sheet | https://images.carid.com/hypertech/perfomance-chips/pdf/62004-2009-2012-nissan-370z-3-7l-dyno-charts.pdf | yes |
| n/s | ~308 | 311/258 | +3-4 peak, +6 in places (1-2%) | MAG, G37S with breathing mods | https://motoiq.com/project-infiniti-g37s-part-4-uprev-osiris-tuner/2 | yes |

Stock calibration and tuned values:
- Knock control is OFF above 6000 rpm on the stock calibration; learned advance adds up to +2 deg when no knock. https://ecutek.atlassian.net/wiki/spaces/SUPPORT/pages/7143430/370Z+ProECU+Tuning+Guide
- Throttle does not fully open below 2400 rpm (some cars ~3200): Torque Filtering WOT maps. This is a low-rpm effect. https://ecutek.atlassian.net/wiki/spaces/SUPPORT/pages/7143430/370Z+ProECU+Tuning+Guide
- Open loop above mid load; example fuelling 12.2:1 at 7600 rpm with ~84% injector duty at ~335 bhp, so little E85 room on stock injectors. https://ecutek.atlassian.net/wiki/spaces/SUPPORT/pages/7143430/370Z+ProECU+Tuning+Guide
- No page opened gives stock spark in degrees.

**Target band, tune only:** +1 to 5% peak; the real gain is +4 to 12% torque around 2000. Medium. By fuel: 87 -2 to 1% hp, -2 to 1% tq (low, estimate: retuned for 87, against stock on 91); 91 1 to 3% hp, 1 to 4% tq (medium); 93 1 to 5% hp, 1 to 5% tq (medium); E85 2 to 6% hp, 2 to 7% tq (low, estimate; injectors ~84% on petrol).

## n54: BMW N54, 302 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 93 | 240/273 | 313/378 | +73/+105 (30%/38%) | TUNER, but same car, same day, same Mustang dyno | https://www.cobbtuning.com/bmw-n54-power-gains/ | yes |
| 91 | 227/248 | - | - | MAG/maker test; exhaust listed on the car, baseline may not be fully stock | https://official.bankspower.com/?p=1687 | yes |
| 91 | 265 | - | - | FORUM, "pure stock", dyno n/s | https://acurazine.com/forums/car-talk-5/quick-335is-stock-dyno-run-836338/ | yes |
| 93 | - | - | "~110 rwhp, 150 rwtq" - reader's estimate, one catless | FORUM | https://g42.bimmerpost.com/forums/showthread.php?p=4824605 | yes |

Stock calibration and tuned values:
- Stock logs on 91: 8.75 psi at 5545 rpm; cylinder 1 spark +5.25 deg at peak power (5574), +7.9 at 2393; knock retard -1 to -7 deg from 5000 to 6700; manifold air 124-151F. So the stock car IS knock limited on 91 yet still gains 25%+, because the gain is boost. https://official.bankspower.com/?p=1687
- WOT AFR on tuned pump gas 13.5-14 at peak torque, 12.5-13 at peak power; tune boost ~13 psi, spark dips ~4 deg midrange and bottoms at 4700-5300. https://bmwtuning.co/bmw-n54-data-logging-with-jb4/
- Tuned cars log 9 deg at 5600 and 13-14 at 6500 (93 + meth). https://g42.bimmerpost.com/forums/showthread.php?p=6964522

**Target band, tune only:** +22 to 31% whp and +30 to 40% torque on 93. Medium on 93, low on 91. By fuel: 91 15 to 26% hp, 22 to 34% tq (low, no 91 before/after found); 93 22 to 31% hp, 30 to 40% tq (medium); E85 28 to 42% hp, 38 to 55% tq (low, estimate, E30-40 blend).

## b58-m0: BMW B58B30M0, 320 hp class

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 93 | 337/412 | 445/542 | +108/+130 (32%/32%) | TUNER, 100% stock 2020 Supra, boost held at 21 psi to redline: upper bound | https://nationalspeedinc.com/?p=16419 | yes |
| 98 RON (~93) | ~300 | ~390 | +90 (30%) | FORUM 3 runs each. Stage 2 map, stock downpipe but resonator out | https://spoolstreet.com/threads/mission-performance-b58-tune-dyno-results.3873 | yes |
| 91 / 93 / E30 | 320-330 | 360-370 / 370-380 / 380-400 | ~12% / 15% / 20% | TUNER estimates with an intake | https://bmwtuning.co/bmw-b58-mhd-tuning-guide-info-hp-gains/ | yes |

Stock calibration and tuned values:
- WOT table at 6500 rpm (owner compiled): stock 10.5 psi, AFR 14.0, 17.5 deg. BM3 Stage 1 91: 17.2 psi, 12.3, 10 deg. Stage 1 93: 16.5 psi, 12.7, 12 deg. Stage 1 E30: 16.5 psi, 12.7, 15 deg. MPPSK: 14 psi, 12.74, 8.5 deg. https://f30.bimmerpost.com/forums/showthread.php?p=25207035
- Stock M140i log: boost peaks 17 psi at 3000-4000, tapers to 11 at redline; AFR 14.4 through peak torque, 13s above 4700; spark low single digits at peak load rising to ~12 at the top. https://f30.bimmerpost.com/forums/showthread.php?p=25237819
- Stock boost ~12 to 18-19 psi tuned (spoolstreet). Tuners run LESS spark and more boost.

**Target band, tune only:** +15 to 31% on 93 (centre ~22%). Medium. By fuel: 91 12 to 20% hp, 18 to 28% tq (medium); 93 15 to 31% hp, 20 to 32% tq (medium); E85 20 to 35% hp, 25 to 38% tq (low, E30 blend, not straight E85).

## b58-m1: BMW B58B30M1, 382 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 388 | - | - | MAG (Car and Driver via Motor1) | https://www.motor1.com/news/423145/2021-toyota-supra-dyno/ | yes |
| n/s | 343 best of 330/340/343; another 339 | - | - | FORUM, two cars | https://www.supramkv.com/threads/2021-supra-dynoed.10926/post-157586 | yes |
| E30 | not measured | 442/434 | no baseline: +14% against 388, +29% against 343 | FORUM, tune only, dyno n/s | https://www.supramkv.com/threads/dyno-result-2021-supra-bootmod-3-ots-stage-1-e30-tune.14452/latest | yes |

Stock calibration and tuned values:
- No M1 stock spark/boost log found. Use the M0 shape with higher boost and lower compression, and call it an ESTIMATE.

**Target band, tune only:** +10 to 19% on 93. Low: no before/after pair found. By fuel: 91 7 to 14% hp, 10 to 20% tq (low, estimate); 93 10 to 19% hp, 14 to 25% tq (low, estimate from E30 result and M0); E85 14 to 26% hp, 18 to 32% tq (low, E30 blend).

## ea888-gti: VW EA888.3 GTI, 220 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 207/282 | 282/325 | +75/+43 (36%/15%) | TUNER dealer, same day, same Mustang, intake on both. Stage 1+ file | https://www.shopdap.com/blog/post/mk7-gti-performance-software-tuning-charlotte.html | yes |
| n/s | 216/258 | not in text | - | MAG (reader quotes the video) | https://grassrootsmotorsports.com/forum/grm/video-is-a-tune-worth-it-we/273529/page1 | yes |
| n/s | - | ~260 on a Stage 1 | about +20% against 216, different dynos | TUNER, Dynapack | https://www.mishimoto.com/engineering/2015/11/volkswagen-mk7-gti-induction-part-3-dyno-testing-results | yes |
| n/s | 245/310 | 306/360 | +61/+50 (25%/16%) | TUNER, UK, probably crank | https://wayside-performance.co.uk/blogs/latest/mk7-golf-gti-is20-conservative-tune-for-nurburgring-use | yes |
| 91 | 210/258 (rating) | 297/346 | +41%/+34%: inflated, baseline is the rating the engine already beats | TUNER claim | https://www.getunitronic.com/ecu-tuning/volkswagen-gti-20l-tsi-ea888-2015-2015-stage1 | yes |

Stock calibration and tuned values:
- Stock car makes roughly its crank rating at the wheels: under-rated.
- No stock spark, boost or lambda log could be opened.

**Target band, tune only:** +18 to 32% on 93 (centre ~25%). Medium. By fuel: 91 14 to 25% hp, 12 to 25% tq (medium); 93 18 to 32% hp, 15 to 30% tq (medium); E85 22 to 38% hp, 20 to 38% tq (low, estimate, E25-30 blend).

## ea888-r: VW EA888.3 Golf R, 292 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 95 RON (~91) | n/s | n/s | +12.7%/+22.4% peak, +35% at 4000 | TUNER, 2018 Golf R DSG | https://cobbtuning.atlassian.net/wiki/x/O4FILQ | yes |
| 98 RON (~93) | n/s | n/s | +18.6%/+28.8% peak, +42% at 4000 | TUNER, same | https://cobbtuning.atlassian.net/wiki/x/O4FILQ | yes |
| 91 | n/s | 246/265 | +15 peak (reader), ~+30/+30 midrange; Stage 3 map with intercooler and downpipe, low-reading dyno | MAG | https://motoiq.com/volkswagen-golf-r-mk7-apr-intercooler-cobb-tuning-accessport-downpipe/8 | yes |

Stock calibration and tuned values:
- COBB Stage 1 boost, US: 91 = ~21 psi peak, 93 = ~22 psi, both to ~16 at 6800; flex adds up to 2 psi at E30. https://cobbtuning.atlassian.net/wiki/spaces/PRS/pages/759726458/Map+Notes+for+USDM+Mk7+Golf+R
- ECU works to a torque model: raising boost targets without the torque-limit tables does nothing, and the throttle closes on overshoot. https://forum.hptuners.com/showthread.php?p=803152
- No stock spark numbers found.

**Target band, tune only:** +12 to 19% peak on 93, but +35 to 42% at 4000 rpm. Medium (one vendor, one stingy magazine). By fuel: 91 7 to 13% hp, 15 to 23% tq (medium, cut below the vendor figure); 93 12 to 19% hp, 20 to 29% tq (medium); E85 14 to 24% hp, 22 to 34% tq (low, estimate, E30).

## fa20dit: Subaru FA20DIT, WRX, 268 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 91 | 244/256 (248.7/261.2 with cat-back) | 255.9/277.8 | +7 to +12 whp/+17 to +22 (3-5%/6-8%) | MAG. Factory-map pulls ranged 217-243 whp, so it can look like +38 | https://dsportmag.com/?p=29573 | yes |
| 92 | 197.7/228 | 223/249 off the shelf, 230.6/257 custom | +25-33/+21-29 (13-17%/9-13%) | TUNER, same dyno; stock runs were unstable and had knock learning in | https://preracing.com/blogs/custom-builds/the-new-2015-subaru-wrx-stock-tuned-and-track-tested | yes |
| n/s | ~251/267 | 282/319 with turbo-back, 313/344 with intake, exhaust, intercooler | not tune only | TUNER, Mustang | https://www.cobbtuning.com/2015_wrx_tuning_results/ | yes |

Stock calibration and tuned values:
- Stock boost spikes to nearly 20 psi, then unstable; on 92 the custom tuner LOWERED boost and spark to gain power (preracing). Learned knock had pulled the off-the-shelf map to an IAM of 0.5.
- No stock spark values found.

**Target band, tune only:** +3 to 10% on 91, +5 to 14% on 93. Medium. By fuel: 91 3 to 10% hp, 6 to 11% tq (medium); 93 5 to 14% hp, 7 to 14% tq (medium); E85 12 to 22% hp, 14 to 26% tq (low, estimate, E30; DI pump limits it).

## ej257: Subaru EJ257, STI, 305 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 234.4/280.8 | 262.3/293.8; 268.9/298.3 at +1.5 psi | +28 to +34.5 (12-15%)/+13 to +17.5 (5-6%) | MAG, same AWD Dynapack, 2011 STI | https://dsportmag.com/the-tech/test-n-tune/2011-subaru-impreza-sti-gvb-part-1/2/ | yes |
| n/s | 233/247.5 | 240/280 | +7/+32.5 (3%/13%) | MAG, off-the-shelf Stage 1, Dynapack | https://speed.academy/subaru-sti-dyno-test-cobb-tuning-stage-2-power-package/ | yes |
| 92 | ~260/265 | ~285/315 | +25/+50 (10%/19%), gain is low and mid rpm | TUNER, 2015 | https://perrin.com/blog/post/perrin-tunes-2015-sti-w-cobb-accessport | yes |

Stock calibration and tuned values:
- Stock boost peaks 14.9 psi; tuned to 15.1, then 16.5 (dsportmag).
- Stock spark from 5000 to redline is "highly optimized and there isn't much to gain"; it takes more spark lower down; power stops rising at ~6000 whatever you do (perrin).
- Trade: raising boost 11.5 to 18 psi on 91 needed 8-10 deg LESS spark, and 16 psi ran quicker (EJ255). https://www.hpacademy.com/forum/general-tuning-discussion/show/subaru-ej25-timing-v-s-boost/
- Tuned WOT AFR ~11.5; a COBB map ran ~10.3 (speed.academy).

**Target band, tune only:** +3 to 11% on 91, +6 to 15% on 93. Medium. By fuel: 91 3 to 11% hp, 5 to 16% tq (medium); 93 6 to 15% hp, 6 to 18% tq (medium); E85 12 to 22% hp, 15 to 28% tq (low, estimate; stock injectors limit it).

## 9a2-carrera: Porsche 9A2 3.0T, 991.2 Carrera, 370 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 91 | 367/336 | 431/448 | +64/+112 (17%/33%) | TUNER, wheels | https://www.cobbtuning.com/porsche-991-2-power-gains-with-accessport-tuning/ | yes |
| 93 | 367/336 | 435/460 | +68/+124 (18.5%/37%) | TUNER, wheels | https://www.cobbtuning.com/porsche-991-2-power-gains-with-accessport-tuning/ | yes |
| 93 (tuned) | 337/322 (C2) | 404/450 (a T with slip-on) | +20%/+40%, two different cars; GIAC T 393/398 | FORUM dyno day, Mustang, uncorrected | https://rennlist.com/forums/991/1144679-991-2-dyno-day-results-c2-ct-giac-ct-cobb-c2s-x51.html | yes |

Stock calibration and tuned values:
- Stock peak boost 13 psi (S 16, GTS 18). The ECU closes the throttle when torque overshoots. Factory mixture is very lean and enriches only at high load; tuned to 12.5-12.2. Learned octane persists. https://cobbtuning.atlassian.net/wiki/x/CgAiQg
- COBB Stage 1 boost 18 psi +/-2 tapering, on both 91 and 93. https://cobbtuning.atlassian.net/wiki/spaces/PRS/pages/433356875/Porsche+991.2+Carrera+Map+Notes
- No stock degrees found.

**Target band, tune only:** +15 to 20% whp and +28 to 38% torque on 93. High: an independent dyno day lands on the vendor number. By fuel: 91 13 to 18% hp, 25 to 34% tq (medium); 93 15 to 20% hp, 28 to 38% tq (high); E85 20 to 28% hp, 32 to 45% tq (low, estimate).

## audi-25-tfsi: Audi 2.5 TFSI, RS3, 394-400 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 340/320; 343/339 | - | - | FORUM, two stock cars, AWD Mustang | https://audizine.com/forum/showthread.php/862051-My-bone-stock-2018-RS3-dyno-numbers | yes |
| 91 | - | - | +40/+50 (about 12%/15%) | FORUM, owner with 034 Stage 1 | https://audizine.com/forum/showthread.php/992991-Very-last-review-034-stage-1 | yes |
| 91 | 400/354 (rating) | 476/469 | +19%/+32% | TUNER claim, from the rating | https://www.getunitronic.com/ecu-tuning/audi-rs3-2019-stage1 | yes |
| 91 to E85 | ~394 | 459-542 | +66 to +132 hp (17-33%) | TUNER claim | https://audizine.com/threads/the-apr-rs3-development-car-is-here.774677/ | yes |

Stock calibration and tuned values:
- A TT RS stock measured 438 hp/387 lb-ft crank on 93 on a Maha dyno (tuner): under-rated, so gains counted from 400 are too big. https://audizine.com/forum/showthread.php/786739-Measured-Stock-HP-and-Torque-for-New-TTRS
- No stock boost, spark or lambda log found.

**Target band, tune only:** +9 to 17% on 91, +12 to 21% on 93. Low to medium. By fuel: 91 9 to 17% hp, 14 to 25% tq (medium); 93 12 to 21% hp, 17 to 28% tq (low); E85 18 to 30% hp, 22 to 38% tq (low, vendor claims only).

## audi-40-tfsi: Audi 4.0 TFSI, C7 S6, 420 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 91 | 369.3/352.3 | 395.5/469.2 | +26/+117 (7%/33%) | SAME-DYNO Mustang, uncorrected, ~4000 ft density altitude | https://www.audizine.com/forum/showthread.php/714148-Dyno-Results-Stock-vs-APR-Stage-1-vs | yes |
| 93 | 400/460 | 460/570 | +60/+110 (15%/24%) | SAME-DYNO Dynocom, gearbox tune too | https://www.audizine.com/forum/showthread.php/724598-Before-and-After-Dyno-Results-S6-EPL-Stage-1 | yes |
| 93 | 414.8/436.2 | 531.4/664.2 | +117/+228 (28%/52%) | SAME-DYNO Mustang, intake on both runs: outlier high | https://audizine.com/forum/showthread.php/741521-2016-Audi-S6-Dyno-Results-Before-and-After-APR-Stage-I-Tune | yes |
| 93 | 399/374 | - | - | FORUM, stock | https://forums.audirevolution.net/t/4-0-tfsi-stock-dyno-figures-s6-s7/4097 | yes |

Stock calibration and tuned values:
- Stock cars make 370-415 at all four wheels against a 420 rating: strongly under-rated.
- Audi recommends 91 (95 RON) (audirevolution).
- No stock boost or spark log found.

**Target band, tune only:** +7 to 15% on 91, +14 to 26% on 93; torque rises far more than power. Medium. By fuel: 91 7 to 15% hp, 22 to 35% tq (medium); 93 14 to 26% hp, 24 to 45% tq (medium); E85 18 to 32% hp, 30 to 50% tq (low, E25-36 blend; the same Mustang car made 433-454 with intake/downpipe).

## m177: AMG M177, C63 S, 503 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 93 | 470 | 538/596 | +68 (14.5%) | FORUM, Stage 1, stock intake and exhaust, dyno n/s | https://mbworld.org/forums/c63-c63s-amg/873511-2016-c63s-dyno-chart.html | yes |
| n/s | 465-480 | - | "about 60-70" (13-15%) | FORUM, one member's summary of the dyno tests seen | https://mbworld.org/forums/c63-c63s-amg/632840-dyno-results.html | yes |
| 91 vs E25-30 | - | - | only +3 whp from ethanol; the page does not say whether the file changed | FORUM, catless/mufflerless | https://mbworld.org/forums/c63-c63s-amg/873511-2016-c63s-dyno-chart.html | yes |

Stock calibration and tuned values:
- No stock boost, spark or lambda log found.
- Read the ethanol result as a hint that knock was not the limit on that car, not as proof.

**Target band, tune only:** +12 to 15% on 93. Medium. By fuel: 91 8 to 13% hp, 12 to 22% tq (low, estimate from 93); 93 12 to 15% hp, 15 to 25% tq (medium, torque baseline not found); E85 15 to 24% hp, 18 to 30% tq (low, estimate).

## rb26dett: Nissan RB26DETT, GT-R, 276 hp rating

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 98 RON (~93) | 190-200 rwkW on stock ECU | ~220-230 rwkW remapped at modest boost; 240 with restrictor out | +10 to 20%; +20 to 26% with the boost restrictor out | FORUM, one member's summary, bolt-on exhausts likely | https://www.sau.com.au/forums/topic/296970-222rwkw-on-stock-boost | yes |
| n/s | 170-180 awkW | - | ECU 20+ awkW (11%), boost alone 15+ awkW (8%) | Guide, no dyno sheets | https://pop.zerotohundred.com/forums/threads/nissan-skyline-gt-r-tuning-guide.112238 | yes |
| n/s | - | - | +30 kW, +100 Nm with tune AND boost 10/14 to 14/17 psi | FORUM R33 GT-R | https://www.sau.com.au/forums/topic/270342-just-got-my-car-tuned-r33-gtr/page/4 | yes |

Stock calibration and tuned values:
- Stock boost quoted 7-10 psi, about 0.7-0.8 bar; ~1 bar (14 psi) with the restrictor out. https://www.sau.com.au/forums/topic/150126-gtr-boost
- Restrictor out on the stock ECU: it "pours in the fuel and dumbs it down" - richer and retarded, so boost alone disappoints. https://www.sau.com.au/forums/topic/296970-222rwkw-on-stock-boost
- A mapped car reads ~29 deg at peak power, still rich, ~220 rwkW (same thread; one post, treat with care).
- Stock maps are said to be over-advanced with knock control pulling back. https://www.hpacademy.com/forum/general-tuning-discussion/show/rb26-r33-nissan-manufacturer-fuelignition-map
- No opened page shows the stock map itself.

**Target band, tune only:** +9 to 18% on 93 at near-stock boost. Low. By fuel: 91 5 to 12% hp, 5 to 12% tq (low, estimate; Japan spec is 100 RON); 93 9 to 18% hp, 9 to 18% tq (low, stock restrictor in place; +20-26% if taken out); E85 12 to 22% hp, 12 to 25% tq (low, estimate; stock injectors run out).

## 2jz-gte: Toyota 2JZ-GTE, Supra TT, 320 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 275/257 | - | - | MAG write-up of a dyno video, stock 1993 | https://autos.yahoo.com//stock-mkiv-toyota-supra-runs-220400525.html | yes |
| n/s | - | 390/404 | +42% but with exhaust, intake and boost controller | FORUM, Aristo VVT-i | https://www.clublexus.com/forums/gs-2nd-gen-1998-2005/871132-dyno-run-1998-toyota-aristo-2jz-gte-vvt-i-bpu-only.html | yes |
| n/s | - | 370-410 (BPU cars) | boost step alone ~+30 rwhp to ~18 psi (11%), on freed-up exhaust | FAQ | https://www.streetdirectory.com/travel_guide/51/cars/faq_on_modifying_the_toyota_supra.html | yes |

Stock calibration and tuned values:
- Stock boost 11-12 psi (0.76 bar); fuel cut at ~14-15 psi (1 bar held 3 s). https://www.supramania.com/threads/bpu-1st-steps-in-tuning-the-2jzgte.55626/latest and the FAQ above
- Stock mixture very rich: ~10:1 at 11 psi reported (clublexus Aristo thread); 10-11 at full raised boost https://mkivsupra.net/topic/238643-bpu-boost
- The factory ECU is not normally reflashed: "tune only" means a piggyback or standalone. No stock spark map could be opened.

**Target band, tune only:** +8 to 17% on 93 without breaching fuel cut or touching the exhaust. Low. By fuel: 91 5 to 12% hp, 5 to 13% tq (low, estimate); 93 8 to 17% hp, 8 to 18% tq (low, staying under the ~14 psi cut); E85 12 to 22% hp, 14 to 26% tq (low, estimate).

## ls1: GM LS1, C5 Corvette, 350 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | - | - | "5-10 hp typically" on a 100% stock C5 (1.5-3%) | Dyno tuner's statement | https://www.corvetteforum.com/forums/c5-scan-and-tune/3992633-what-gains-from-a-tune.html | yes |
| n/s | 332/347 (dyno sheet) | no gain | 0 after a dozen pulls, AFR 12.5 moved to ~13; detonation reported | SAME-DYNO, near-stock C5 | https://www.corvetteforum.com/forums/c5-scan-and-tune/396199-no-power-increase-with-ls1-edit.html | yes |
| n/s | - | - | +17/+13, "a degree or 2" of spark, so mostly fuel | FORUM, tuning only (F-body forum) | https://ls1tech.com/forums/pcm-diagnostics-tuning/100091-my-gains-ls1-edit.html | yes |
| n/s | 308/315 | 330/337 | +22/+22: car has mods | FORUM | https://www.corvetteforum.com/forums/c5-tech/1291417-typical-gains-on-dyno.html | yes |

Stock calibration and tuned values:
- Stock C5 logs ~28 deg at WOT; adding 2 deg gained nothing and gave no knock. https://www.corvetteforum.com/forums/c5-tech/850338-how-much-timing-do-stock-c5s-like.html
- 2000 LS1 high-octane table: 27-28 deg to ~3800 rpm, 23-24 from ~3800 to 4800. https://ls1tech.com/forums/pcm-diagnostics-tuning/297725-2000-ls1-stock-tune-timing-drops-off-peak-power.html
- Others log 23-25 (WOT), tuners settle at 26-30 on 93. https://ls1tech.com/forums/dynamometer-results-comparisons/282225-how-much-timing-you-seeing-wot-tuned.html
- Stock WOT AFR high 11s; tuners go to 12.5-12.8 and that is where the power is (https://www.corvetteforum.com/forums/c5-scan-and-tune/3992633-what-gains-from-a-tune.html).

**Target band, tune only:** +1 to 4% (3-12 whp), nearly all from leaning out PE. Zero is a real result too. Medium. By fuel: 87 -3 to 0% hp, -3 to 0% tq (low, estimate: retune for 87, against stock on 91); 91 1 to 4% hp, 1 to 4% tq (medium); 93 1 to 5% hp, 1 to 4% tq (medium); E85 3 to 7% hp, 3 to 7% tq (low, estimate).

## ls6: GM LS6, CTS-V, 400 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 321/265 | 325/304 | +4 peak (1.2%); torque figure suspect (3rd-gear pulls) | FORUM, stock C5 Z06 | https://www.corvetteforum.com/forums/performance-results/3955411-cam-only-c5-z06-makes-440-430-sae-prev-thread.html | yes |
| n/s | - | - | ~10 hp, no baseline | FORUM, Z06 | https://www.corvetteforum.com/forums/c5-general/2887084-z06-tune.html | yes |
| n/s | stock CTS-V | - | +29/+25 with headers AND hi-flow cats AND tune: ceiling for all three | SAME-CAR | https://ls1tech.com/forums/cadillac-cts-v-2004-2007-gen-i/1752831-04-cts-v-dyno-graphs-baseline-kooks-1-75-high-flow-cats-tune.html | yes |

Stock calibration and tuned values:
- No LS6 spark log found; one owner calls the stock AFR "pretty rich". Use LS1 behaviour.

**Target band, tune only:** +1 to 4%. Medium-low. By fuel: 91 1 to 3% hp, 1 to 4% tq (low); 93 1 to 4% hp, 1 to 4% tq (medium); E85 3 to 7% hp, 3 to 7% tq (low, estimate).

## lq4: GM LQ4 6.0 truck

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 87 | 311/~313 | 315 | +4 (1.3%) | TUNER, 2007 Suburban 6.0: NOT an LQ4 (later 6.0) | https://images.carid.com/hypertech/perfomance-chips/pdf/32501-2009-gm-truck-suv-6-0l-dyno-charts.pdf | yes |
| premium | 311/~313 | 316/319 | +5 (1.6%) | TUNER, same | https://images.carid.com/hypertech/perfomance-chips/pdf/32501-2009-gm-truck-suv-6-0l-dyno-charts.pdf | yes |

Stock calibration and tuned values:
- LQ4 low- and high-octane spark tables differ by ~10 deg at 4400 rpm / 0.60 g/cyl, so a knocking truck on 87 loses a lot and premium gives some back untuned. https://tahoeyukonforum.com/threads/real-benefits-to-91-93-octane-in-a-regular-lq4.150139/page-3
- 9.4:1 compression; 87 is workable. https://ls1tech.com/forums/pcm-diagnostics-tuning/1641581-tune-stock-lq4.html
- Owners call it one of GM's more detuned engines, without numbers. https://www.gm-trucks.com/forums/topic/78256-lq4-60-tune/

**Target band, tune only:** +1 to 4% on 87, +2 to 7% on premium. Low: no LQ4 before/after found. By fuel: 87 1 to 4% hp, 1 to 5% tq (low); 91 2 to 6% hp, 2 to 6% tq (low, against stock on 87); 93 2 to 7% hp, 2 to 7% tq (low, against stock on 87); E85 3 to 8% hp, 4 to 9% tq (low, estimate).

## lm7: GM LM7 5.3 truck

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 87 | 257/271 | 267/284 | +10/+13 (3.9%/4.8%) | TUNER, 2009 5.3: later engine | https://images.carid.com/hypertech/perfomance-chips/pdf/32501-2009-gm-truck-suv-5-3l-dyno-charts.pdf | yes |
| premium | 257/271 | 272/287 | +15/+16 (5.8%/5.9%) | TUNER, same | https://images.carid.com/hypertech/perfomance-chips/pdf/32501-2009-gm-truck-suv-5-3l-dyno-charts.pdf | yes |
| 93 | 255/277 | 263/~290 | +8/+12-13 (3.1%/4.5%) | SAME-DYNO, two runs each back to back, exhaust on both, engine not named | https://www.gm-trucks.com/forums/topic/123289-dyno-day-results/ | yes |
| n/s | 220/253 | 250/300 | +30/+47 with intake: do not use as tune only | FORUM | https://www.gm-trucks.com/forums/topic/138546-dynod-53-lm7-silverado/ | yes |

Stock calibration and tuned values:
- One owner reads the stock 5.3 table at ~17-19 deg WOT where the LS1 has 25-26 (7-8 deg more). An AFR adder can put ~7 deg on top. https://ls1tech.com/forums/pcm-diagnostics-tuning/1632252-hp-tuners-5-3-timing-table-vs-ls1-timing-table.html
- A 2006 5.3 logs 25-27 deg WOT stock, and stock fuelling is very rich. https://forum.hptuners.com/showthread.php?p=279703
- Tuned: MBT ~26 deg with 706/862 heads, but 24 costs little; 20-22 at peak torque; 23-25 on 87 for some, not all. https://forum.hptuners.com/showthread.php?106833-How-much-timing-can-a-5-3-gen-3-p01-00-silverado-handle&p=756515#post756515

**Target band, tune only:** +2 to 4% on 87, +3 to 6% on premium. Medium. By fuel: 87 2 to 4% hp, 2 to 5% tq (medium); 91 3 to 5% hp, 3 to 6% tq (medium, against stock on 87); 93 3 to 6% hp, 4 to 6% tq (medium, against stock on 87); E85 4 to 8% hp, 5 to 9% tq (low, estimate).

## lr4: GM LR4 4.8 truck

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 87 | 247/256 | 259/262 | +12/+6 (4.9%/2.3%) | TUNER, 2007-09 4.8: later engine | https://images.carid.com/hypertech/perfomance-chips/pdf/32501-2007-2009-gm-truck-suv-4-8l-dyno-charts.pdf | yes |
| premium | 247/256 | 261/262 | +14/+6 (5.7%/2.3%) | TUNER, same | https://images.carid.com/hypertech/perfomance-chips/pdf/32501-2007-2009-gm-truck-suv-4-8l-dyno-charts.pdf | yes |
| n/s | 220-225/240-245 | - | - | FORUM, "bone stock 4.8s generally" | https://www.gm-trucks.com/forums/topic/12254-anybody-dynod-a-stick-48/ | yes |

Stock calibration and tuned values:
- No LR4 stock spark log. Use LM7 behaviour.

**Target band, tune only:** +2 to 4% on 87, +3 to 6% on premium. Low. By fuel: 87 2 to 4% hp, 1 to 3% tq (low); 91 3 to 5% hp, 2 to 4% tq (low, against stock on 87); 93 3 to 6% hp, 2 to 5% tq (low, against stock on 87); E85 4 to 8% hp, 4 to 8% tq (low, estimate).

## hemi-392: 6.4 Hemi 392

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| 93 | 421/411 | 440/426 | +19/+15 (4.5%/3.6%) | SAME-DYNO Mustang MD1100, 2015 Scat Pack, stock except a larger throttle body (on both runs as far as the thread says) | https://forum.hptuners.com/showthread.php?p=395912 | yes |
| premium | 446/438 | 453/450 | +7/+12 (1.6%/2.7%); best +13 hp @5200, +18 lb-ft @3150 | TUNER, Grand Cherokee 6.4 | https://images.carid.com/hypertech/perfomance-chips/pdf/705005-2011-2014-dodge-grand-cherokee-6-4l-dyno-charts.pdf | yes |

Stock calibration and tuned values:
- KEY FACT: on 93 "any timing added was equally taken back by the knock sensors"; the engine did not want more than ~15 deg at WOT, and it still found +19 whp elsewhere. https://forum.hptuners.com/showthread.php?p=395912
- That a Hemi loses on regular: 5.7 Charger R/T +14 hp/+23 lb-ft on 93 over 87 (Car and Driver, a 5.7, not a 6.4). https://autos.yahoo.com/buying-premium-honda-cr-v-130000817.html

**Target band, tune only:** +2 to 5% on 93, from fuel, cam and torque tables, not spark. Medium. By fuel: 87 -5 to -1% hp, -5 to -1% tq (low, estimate, against stock on 91); 91 1 to 4% hp, 1 to 3% tq (medium); 93 2 to 5% hp, 2 to 4% tq (medium); E85 4 to 8% hp, 4 to 8% tq (low, estimate).

## fa20d: Subaru FA20D, BRZ/FR-S/86, 200 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 165 | ~175 | +10 at 6500-7600, +5-6 lb-ft almost everywhere (6%/~4%) | TUNER, own dyno | https://perrin.com/blog/post/brz-fr-s-ecu-tuning-has-begun | yes |
| n/s | - | - | +6.5 then +7 whp; 4 deg more spark gave only ~2 whp | FORUM, tuner's own dyno, filter car | https://www.hpacademy.com/forum/reflashing/show/toyota-gt86-ecutek-na1/ | yes |
| n/s | 153/130 | 172/139 | +19/+9 (12%/7%) WITH a test pipe | SAME-DYNO Dynojet | https://www.revscene.net/forums/689454-frs-dyno-results-tuned.html | yes |
| E85 | not stated | 201 | about +15-20% against the usual 165-175 Dynojet stock (my comparison) | TUNER, all stock hardware | https://www.delicioustuning.com/node/261 | yes |

Stock calibration and tuned values:
- Open loop AFR can be as rich as 10.5:1. No stock degrees given. https://ecutek.atlassian.net/wiki/spaces/SUPPORT/pages/11796660/BRZ+FRS+GT86+ProECU+Tuning+Guide
- A tutor sees no reason to run as rich as 12.2:1 (hpacademy thread above).

**Target band, tune only:** +4 to 7% on 93; E85 is the big one at +10 to 18%. Medium. By fuel: 91 3 to 6% hp, 3 to 5% tq (medium); 93 4 to 7% hp, 3 to 6% tq (medium); E85 10 to 18% hp, 8 to 15% tq (medium).

## m156: AMG M156, E63, 507 hp

| Fuel | Stock whp/wtq | Tuned whp/wtq | Gain | Kind of evidence | URL | Opened |
|---|---|---|---|---|---|---|
| n/s | 413.6 | 431.8 | +18 (4.4%) | SAME-DYNO at the tuner, W211 E63 | https://mbworld.org/forums/w211-amg/426261-e63-dyno-run-stock-vs-ecu-flash.html | yes |
| 91 | 383/375 | 430/391 | +47/+16 (12%/4%) | SAME-DYNO Dynojet, C63 (451 hp rating), airbox and filters on both | https://mbworld.org/forums/c63-amg-w204/645436-eurocharged-v5-dyno-before-after.html | yes |
| 93 | 405/373 | 445 (453 claimed)/400 | +40-48 (10-12%) | Dynojet, different days, C63 P31 | https://mbworld.org/forums/c63-amg-w204/493048-p31-tune-only-power.html | yes |
| 91 | ~332 | 388 | +56 (17%) | TUNER dyno, C63 | https://mbworld.org/forums/c63-amg-w204/351464-before-after-gintani-tune.html | yes |

Stock calibration and tuned values:
- The C63 is the same engine detuned in software (451 hp), so its tune mostly gives back the E63 rating. DO NOT use C63 percentages for the 507 hp preset.
- Near-stock C63 logs 21-24 deg above 5000 rpm (24 max in cool air). https://mbworld.org/forums/c63-amg-w204/672998-how-much-timing-you-guys-seeing-high-rpm-wot.html
- A tuner's base file ~20 deg at the top, a 93 header file 24; ~26.5 on race gas misfired and knocked; AFR 12.85. https://mbworld.org/forums/c63-amg-w204/698368-how-much-power-will-4-deg-add-dyno-inside-print.html
- WOT AFR logged 13.1-13.5. https://mbworld.org/forums/c63-amg-w204/628784-afr-timing-advance-figures.html

**Target band, tune only:** +3 to 6% for the 507 hp E63 (the 451 hp C63 gets 10-14%). Medium, one E63 car. By fuel: 91 2 to 5% hp, 1 to 4% tq (medium); 93 3 to 6% hp, 2 to 5% tq (medium); E85 4 to 9% hp, 4 to 9% tq (low, estimate).

## Not found, so do not cite this file for it
- Stock spark in degrees: vq35de-revup, vq35hr, vq37vhr, both EA888s, LS6, LQ4, LR4, FA20D, FA20DIT, EJ257, 9A2, both Audis, M177, RB26, 2JZ, B58 M1. Any stock map there is an ESTIMATE.
- Factory throttle closing at WOT near redline on the 350Z HR/370Z: only the low-rpm (below 2400-3200) limit is documented on a page I could open.
- A tune-only before/after pair for: N54 on 91, B58 M1, LQ4, a fully stock Rev-Up, 2JZ, RB26.
- The bimmerpost, audizine and vividracing pages that returned pictures only or nothing are left out.

