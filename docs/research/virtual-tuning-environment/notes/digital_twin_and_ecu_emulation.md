# Engine digital twins, virtual calibration and ECU strategy emulation — fact base for the ECU Lab virtual tuning environment

Research date: 2026-12-17. Search coverage: about 20 web searches and fetches. Many primary SAE papers are paywalled, so some findings rest on abstracts and search snippets. Where that is the case it is flagged. Items marked "(older)" pre-date 2020 but still describe current practice.

Codebase context, checked locally: `src/sim/` already contains `cycle.js` (closed-cycle Wiebe pressure trace), `knock.js`, `airflow.js`, `friction.js`, `turbo.js`, `manifold.js`, `live.js`, `tables.js`, `sweep.js` and `coefficients.js`. `cycle.js` and `coefficients.js` reference Wiebe, Woschni or Livengood-Wu/Douaud-Eyzat terms. The physics fidelity needed for a twin is therefore largely present. What is missing is **identification** (fitting those parameters to one car), **ECU-strategy emulation**, and **uncertainty reporting**.

---

## 1. Industry tools, fidelity levels and typical accuracy

### Takeaway
Industry uses a ladder of model fidelity:
- map-based models;
- mean-value engine models (MVEM);
- crank-angle-resolved 0D/1D "fast running models";
- full 1D gas dynamics (GT-POWER/WAVE/BOOST).

For real-time and calibration work, OEMs reduce detailed 1D models to FRM or MVEM form. Published validations of calibrated 1D/0D models typically report torque errors of about 1–5%, and occasionally 7–10%. ECU Lab's crank-angle 0D cycle sits at the "FRM" rung. That is the right rung for a browser twin, provided it is identified against data.

### Cited Findings
- **Published GT-POWER torque accuracy: roughly 1–5%, sometimes 7–10%.**
  - A 2025 MDPI review of GT-POWER for diesel modelling reports that validated simulation errors were generally below 5% against experiment — [MDPI Energies 18(8):1880](https://www.mdpi.com/1996-1073/18/8/1880).
  - Individual studies span from a 0.62% single-point torque match (95.69 vs 95.10 N·m, Kohler diesel thesis) to 7–10% differences in a small-diesel study. The same small-diesel work found a brake-torque error of 3%. These figures come from search snippets of [academia.edu](https://www.academia.edu/52952261/Performance_of_A_Small_Diesel_Engine_by_Experimental_and_Numerical_Simulation_Analysis) and [Mountain Scholar thesis](https://api.mountainscholar.org/server/api/core/bitstreams/3ec92a35-8800-4d94-8255-bcca152e9f36/content), and are not verified in full text.
  - A 2026 SI engine study reports torque error below 5% across all conditions against test-bench data, including a held-out test set — [MDPI Energies 19:1969 (2026)](https://doi.org/10.3390/en19081969) (search snippet).
  - Error definitions differ (RMSE versus pointwise %), so figures are not directly comparable — same search result set.
- **GT-SUITE-RT turns detailed models into real-time models.** GT models are "quickly and semi-automatically converted to real-time capable, fast-running or reduced-order models (FRM, ROM), and ported to popular HiL systems" such as dSPACE and Speedgoat — [Gamma Technologies GT-SUITE-RT](https://www.gtisoft.com/gt-suite-rt/).
- **Fast-running models: step size and the real-time bottleneck.**
  - A 2020 IFAC paper compared an MVEM with a GT-Power FRM. The FRM kept the detailed model's **0.334 ms fixed time step** to limit accuracy loss — [IFAC 2020 paper 3334](https://ifatwww.et.uni-magdeburg.de/ifac2020/media/pdfs/3334.pdf).
  - A Politecnico di Torino thesis on a heavy-duty diesel found that the semi-predictive combustion model was the main barrier to real time, which forced a move to a mean-value model — [PoliTo thesis](https://webthesis.biblio.polito.it/14730/1/tesi.pdf).
- **Real-time models built from dyno data, and their industrial use.**
  - SAE 2020-01-0254 built a GT-SUITE real-time model "solely on engine dynamometer test data" with a generic builder, and reports favourable steady-state and transient results — [SAE 2020-01-0254](https://saemobilus.sae.org/content/2020-01-0254) (abstract via search).
  - SAE 2018-01-0874 (Andric et al., Chalmers/Volvo Penta) built a 1D FRM of a heavy-duty diesel. It agreed satisfactorily with steady-state and transient tests and was used in Volvo Penta's **VIRTEC virtual test cell** for calibration — [SAE 2018-01-0874](https://saemobilus.sae.org/content/2018-01-0874); [Chalmers record](https://research.chalmers.se/en/publication/502822) (older).
- **MathWorks Powertrain Blockset offers two engine fidelities.**
  - The "mapped" engine uses steady-state lookup tables. The "dynamic" engine decomposes behaviour into lower-level components — [MathWorks: Mapped and Dynamic engine models](https://de.mathworks.com/help/autoblks/ug/internal-combustion-mapped-and-core-engine-models.html).
  - The Mapped SI Engine adds turbo lag as a separate, larger time constant when the torque request needs boost. It does not extrapolate beyond its table data — [MathWorks Mapped SI Engine](https://www.mathworks.com/help/autoblks/ref/mappedsiengine.html).
- **Model-Based Calibration Toolbox (MBC).**
  - MBC fits firing and non-firing torque data to **Gaussian process models (GPMs)** through test plans.
  - It treats the firing-data boundary as maximum torque.
  - Non-firing (motoring) torque depends only on speed and must be below zero.
  - The "Calibrate Maps" dialog virtually calibrates the mapped engine's 2D tables from measured data.
  - Source: [MathWorks MBC SI mapped engine example](https://ch.mathworks.com/help/mbc/mbc_gs/si-mapped-engine-torque-input.html).
- **Performance Trends Engine Analyzer Pro.**
  - The vendor positions it for professional engine builders.
  - It "requires more inputs and requires about **200 times more calculation time**" than the standard version.
  - It calculates in finer crank-angle steps and can use full valve-flow curves and cam profile files.
  - Source: [Performance Trends Engine Analyzer Pro](https://performancetrends.com/Engine-Analyzer-Pro.htm).
  - The search found no independent accuracy study. One forum post (unverified) says gross numbers run about 5% high — [CorvetteForum thread](https://www.corvetteforum.com/forums/engine-mods/211725-desktop-dyno-vs-engine-analyzer.html?nojs=1).

### Inferences
- **Target fidelity.** The defensible target for ECU Lab is a crank-angle-resolved 0D cycle (already present) plus an MVEM air path (manifold filling, turbo inertia), both identified per car. Full 1D wave dynamics (GT-POWER class) needs geometry that tuners do not have: runner lengths, port flow, exhaust layout. Adding it would increase unidentifiable parameters, not accuracy.
- **Accuracy claim to market.** A credible claim is "after calibration to your car's logs, torque within ±5% on held-out pulls". That matches what calibrated commercial 1D tools achieve in the literature. Claiming tighter accuracy without dyno-grade data would not be credible to pros.
- **Learn from Engine Analyzer Pro's posture.** Its niche in the hobby/pro space shows that builders accept geometry-driven prediction, but their trust comes from relative (A/B) predictions, not absolute ones. ECU Lab should emphasise deltas, for example "+4.1% torque at 5500 rpm, ±1.5%", over absolute numbers.

### Gaps
- No primary numeric accuracy figures were found for Ricardo WAVE/WAVE-RT, AVL BOOST/CRUISE M or Lotus Engine Simulation. Vendor pages were not fetched in this session.
- Dynomation (Motion Software) accuracy: no sources found.
- No source gives an explicit real-time factor (×RT) for GT-SUITE-RT FRMs.

---

## 2. Model identification from limited data (grey-box, ML, minimum dataset, uncertainty)

### Takeaway
The literature strongly supports **grey-box** identification: a physics MVEM or 0D model with a small number of calibrated multipliers, plus a data-driven correction (neural net or Gaussian process) for residuals. The one directly relevant method paper (MethodsX 2025) recalibrates a 0D/1D model for ECU remapping using only **1 Hz OBD data** and a **single** combustion multiplier. This shows a useful twin can be built from very little data. Its limitations show where that minimal approach breaks.

### Cited Findings
- **Irimescu & Merola (2025), *Calibration of 0D/1D models based on OBD data for quick remapping of SI engine ECUs* ([MethodsX 14:103377, PMC12151240](https://pmc.ncbi.nlm.nih.gov/articles/PMC12151240/)).**
  - **Data:** eight OBD parameters logged at **1 sample/s**: pedal, rpm, intake pressure, coolant temperature, airflow, injection duration, O2 sensor voltage and spark timing.
  - **Single calibrated parameter:** the turbulent Taylor length-scale multiplier (CTLS). Flame-kernel and turbulent-flame-speed multipliers stayed at defaults.
  - **Key assumption:** the OEM spark timing read via OBD is treated as **MBT**, or as the PPP ≈ 16° aTDC / CA50 ≈ 10° aTDC optimum. CTLS is swept until simulated phasing matches. Example: single-cylinder MBT of 20° bTDC at 2000 rpm and 0.7 bar corresponded to CTLS = 4.25. On the three-cylinder engine the torque optimum was near 1.5, and 2.3 was chosen from the PPP/CA50 indicators.
  - **Knock:** Douaud-Eyzat single-zone, with a 15% unburned-mass threshold. The model slightly under-predicted knock at 3000 rpm and predicted spark trends correctly at 2000 and 4000 rpm. It predicted knock at high load where none was recorded.
  - **No torque/BMEP error numbers are reported.**
  - **Stated limitations:**
    - the MBT assumption fails under cold start, catalyst heating or spark trims, which must be screened out of the logs;
    - only two engines were tested, with limited pressure data;
    - only stoichiometric operation was simulated.
- **Grey-box neural-network MVEM.** "Neuro-MVM" (Shamekhi et al., 2015) embeds neural nets in MVEM relations. Calibration remained acceptable with a **60% cut** in the experimental data normally needed — [Expert Systems with Applications, 2015](https://www.sciencedirect.com/science/article/abs/pii/S0957417415001384) (search snippet).
- **Gaussian process as the data-driven half.** Hybrid mean-value process models use a GP as the data-driven augmentation of a physics baseline, which raises accuracy in standard conditions — [Accurate Mean Value Process Models … Hybrid Modeling (ResearchGate)](https://www.researchgate.net/publication/332157238_Accurate_Mean_Value_Process_Models_for_Model-Based_Engine_Control_Concepts_by_Means_of_Hybrid_Modeling).
- **Scalable MVEM with GP combustion.** SAE 2019-01-0195 combines a physics MVEM with a GP DOE in-cylinder combustion model for calibration efficiency — [SAE 2019-01-0195](https://saemobilus.sae.org/content/2019-01-0195) (older; abstract only).
- **VE is the standard identified parameter.**
  - "Some empirical parameters in the model, such as the volumetric efficiency, are identified by using measured operating data from the engine" — [Mean value engine modeling … single-cylinder (SciAlert, 2007)](https://scialert.net/fulltext/?doi=tasr.2007.124.131) (older).
  - MVEMs commonly hold VE as a speed/pressure lookup table in the cylinder model — [Silverlind, LiU MSc thesis (Modelica MVEM)](https://www.vehicular.isy.liu.se/Publications/MSc/01_EX_3242_DS.pdf) (older).
  - Claytex tooling auto-generates calibrated VE parameters from a higher-fidelity model — [Claytex/TECHNIA blog](https://blog.technia.com/en/mbse/engine-model-feature-real-time-application/).
- **Lean virtual calibration (Gottorf et al., RWTH Aachen, *SAE Int. J. Engines* 14(4):531–542, 2021).**
  - Real-time 0D physical models of a turbo-4 gasoline engine: air path, air charge, gas exchange, torque, and a new combustion + **exhaust gas temperature** model.
  - The models were parameterised from only part of the available test-bench data.
  - The generated maps covered air path set points, air charge, spark timing and efficiency, with "satisfying accuracy" against a conventional full-data calibration.
  - No percentage figures are given on the abstract page.
  - Source: [SAE 03-14-04-0032](https://saemobilus.sae.org/articles/lean-approach-virtual-calibration-using-hardware-loop-electronic-control-unit-ecu-capable-engine-simulation-03-14-04-0032).
- **Wiebe fitting practice.**
  - Wiebe parameters are fitted to mass-fraction-burned curves from single-zone heat-release analysis.
  - Heat-release uncertainty is largest early and late in combustion, so the fit window should be limited or the error weighted — [Hellström et al., ASME 2013 (UMich)](https://public.websites.umich.edu/~annastef/papers_hcci/HellstromASME2013ICEFall.pdf) (search snippet).
  - Double-Wiebe models cut prediction error by about 90% where a single Wiebe performed poorly (converted engines) — search snippet from the same result set; primary source not confirmed.
- **Knock-model calibration.**
  - The Douaud-Eyzat (Arrhenius induction time) correlation has two calibration knobs in GT-SUITE: the **Induction Time Multiplier** and the **Activation Energy Multiplier**, fitted to measured knock onset — [Mirzaeian PhD thesis, PoliTo](https://iris.polito.it/retrieve/e384c42f-8def-d4b2-e053-9f05fe0a1d67/MIRZAEIAN%20Mohsen_Polito%20PhD%20thesis.pdf) (search snippet).
  - Changing coefficient sets alone (Yates versus Douaud-Eyzat) moved predicted autoignition onset by **about 10 CAD** — same result set.
  - Douaud-Eyzat fails to predict knock onset as EGR increases — [Energy Conversion & Management, cooled-EGR knock model](https://www.sciencedirect.com/science/article/abs/pii/S0196890414007262).
  - With alternative fuels it over-predicts autoignition as intake pressure rises, giving "severe overestimation of knock already at throttled conditions" — search snippet in the same set.
  - A dimensionless cooled-EGR model locates KLSA overstep with **better than 1 CA** accuracy from one IMPO/(MAPO×W) measurement — [ResearchGate: predictive knock onset with cooled EGR](https://www.researchgate.net/publication/274036420_A_predictive_model_for_knock_onset_in_spark-ignition_engines_with_cooled_EGR).
  - KLSA is defined experimentally as the spark timing at which about **2–3% of cycles knock**.
  - The Livengood-Wu calibration constant varied substantially between engine sizes (methanol engines) — [Calibrating the Livengood-Wu integral for differently sized methanol engines, 2024](https://www.sciencedirect.com/science/article/pii/S2666052024000165). The full text returned HTTP 403, so the numbers were not verified.
- **Friction/road-load from coast-down.**
  - Vehicle coast-down data fit F0 + F1·v + F2·v² (SAE J1263).
  - Transmission drag measured in neutral can be separated out — [EPA/SAE 2020-01-1064 (Moskalik)](https://19january2021snapshot.epa.gov/sites/static/files/2020-05/documents/sae-2020-01-1064-use-trans-data-isola-indiv-loss-coastdown-road-load-coeff.pdf).
  - MathWorks shows least-squares estimation of these coefficients — [MathWorks coast-down example](https://de.mathworks.com/help/sldo/ug/estimate-vehicle-drag-coefficients-by-coast-down-testing.html).
  - Chassis-dyno drum and generator losses bias coefficients relative to on-road coast-down — [NREL 67699](https://nrel.gov/docs/fy17osti/67699.pdf).

### Inferences
- **Recommended identification stack for ECU Lab.** The order follows parameter observability from tuner-grade data. Items marked (*) are engineering inferences, not sourced claims.
  1. **Air charge.**
     - Fit a VE(rpm, MAP) correction surface to logged MAF (or the injector-pulse-derived air mass) and MAP/IAT. A GP or a smoothed table with per-cell variance both work.
     - In speed-density ROMs the OEM VE table is the prior, and the fit learns the residual.
     - This is the best-observed quantity in any log (*).
  2. **Fuel delivery.**
     - Use injector flow and dead-time from ROM tables plus logged pulse width and wideband lambda.
     - Closed-loop fuel trims (STFT/LTFT) directly expose model error in air or fuel (*).
  3. **Combustion phasing.**
     - Copy the MethodsX approach: a single burn-rate multiplier fitted so that the model's MBT matches the ROM's spark at points where knock retard is zero and no trims are active.
     - Report which points were excluded and why (cold, cat heating, knock retard > 0).
  4. **Friction.** Fit an FMEP(rpm) curve to logged deceleration in fuel-cut overrun, with a road-load model from a coast-down in neutral (*). This mirrors MBC's "non-firing torque depends only on speed, must be < 0" constraint.
  5. **Knock.**
     - Calibrate only the Douaud-Eyzat/Livengood-Wu pre-exponential (the induction-time multiplier).
     - Fit it so the predicted onset coincides with logged knock-retard events (knock count > 0) at the observed spark/load/IAT. Keep the activation-energy multiplier at its literature value unless there are many events.
     - Given the documented ±10 CAD sensitivity to coefficient sets, an uncalibrated knock margin should be reported as qualitative only.
  6. **Turbo.** Scale the compressor and turbine maps (mass-flow and efficiency multipliers) so logged boost-versus-rpm and wastegate duty are reproduced in steady state. Then fit the rotor inertia or spool time constant to transient boost rise (*).
  7. **Residual model.** Fit a GP on the torque/boost/lambda residuals. Its posterior variance gives the **confidence band** directly. Inflate it outside the convex hull of logged (rpm, load) points. MBC's GP approach and the "boundary = max-torque envelope" idea are the precedents.
- **Minimum dataset tiers** (inference, built from the sources above):
  - **Tier 0, ROM only.** Seed VE/MAF, injector, MBT/knock-limited spark, torque model and EGT model from the tables. Report "uncalibrated: shape only".
  - **Tier 1, ROM plus 1 Hz OBD log** (the MethodsX regime). Allows a VE check, a fuel-trim correction and one combustion multiplier. Gives good relative predictions at part load.
  - **Tier 2, plus 2–3 WOT pulls in one gear at 10–50 Hz with wideband, knock retard, boost, wastegate duty, IAT and (ideally) EGT.** Pins down the WOT VE, turbo matching, knock onset and the torque curve from vehicle acceleration with the road-load model. This is the practical minimum for credible boost and spark predictions.
  - **Tier 3, plus a dyno sheet or steady-state load-cell points.** Anchors absolute torque. Back-to-back pulls also give the dyno's own repeatability band, which is the floor for the model's error band.
- **Confidence reporting.**
  - Show each predicted channel with a band from GP variance plus parameter covariance from the least-squares fits.
  - Grey out or flag regions outside the logged envelope (the MathWorks mapped engine deliberately refuses to extrapolate).
  - Show the calibration tier achieved.

### Gaps
- No published "minimum dataset" study for aftermarket-grade (OBD/datalog) twins was found beyond MethodsX 2025.
- No source was found that uses a GP specifically to identify VE surfaces; the hybrid-GP literature targets combustion or mean-value outputs generally.
- No Chen-Flynn FMEP identification source was retrieved.
- Woschni heat-transfer tuning: no source retrieved in this session (only MethodsX's mention that a flow-based heat transfer model was used at defaults).
- No numeric torque error for the MethodsX OBD approach, and none for Gottorf 2021 on the abstract page.

---

## 3. Using the ROM itself as data (seeding the twin from OEM calibration)

### Takeaway
Modern torque-structured ECUs (Bosch ME7 onward, and generic equivalents) carry a physically based torque model:
- optimum (MBT-like) spark;
- spark-efficiency and lambda-efficiency multipliers;
- pumping and friction torque;
- air-charge (VE/MAF) model;
- component-protection/EGT models.

These tables are an OEM-measured characterisation of the engine and can seed a twin before any log exists.

### Cited Findings
- **ME7 architecture.** Bosch ME7 (SAE 980801, Gerhardt, Hönninger, Bischof, 1998) is built around central torque and A/F management and "physically-based functions" — [SAE 980801](https://saemobilus.sae.org/content/980801/); [PDF copy, audiclub.fi](https://www.audiclub.fi/audifinns/filedata/fetch?id=1594618) (older, but the architecture persists in later Bosch MED/MG1).
- **MathWorks "SI engine torque structure" model (a simplified version of the Bosch-style calculation).**
  - Brake torque = inner torque × lambda efficiency × spark-retard efficiency, minus pumping torque and friction torque.
  - The spark efficiency table **fMsa** is a function of retard from optimal advance.
  - **SAopt** is "optimal spark advance timing for maximum inner torque at stoichiometric AFR".
  - Source: [MathWorks SI Engine Torque Structure Model](https://it.mathworks.com/help/autoblks/ug/si-engine-torque-structure-model.html).
- **MDBAS module.** An ME7.x tuning document lists "MDBAS: Calculation of the Basic Variables of the Torque Interface" — [Scribd, Tuning ME7 1.8T](https://www.scribd.com/document/396152386/Tuning-ME7-1-8T-pdf) (secondary, low quality).
- **ME7 tuning tables.** ME7 tuning literature covers torque, load and ignition maps, including ME7.1/7.5 variants on C167 with external flash — [Caracal Tech ME7 guide (2026)](https://caracaltech.com/articles/article/82).
- **MethodsX 2025 uses the ROM as data.** It treats the OEM spark map as the engine's MBT/optimum phasing target, which turns ROM content into combustion-model calibration data — [MethodsX 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12151240/).
- **ECU-capable 0D models include EGT.** Gottorf 2021 includes an exhaust-gas-temperature model among its ECU-capable 0D models. OEM-style EGT models are standard elements of the ECU model set, so they can be mirrored — [SAE 03-14-04-0032](https://saemobilus.sae.org/articles/lean-approach-virtual-calibration-using-hardware-loop-electronic-control-unit-ecu-capable-engine-simulation-03-14-04-0032).

### Inferences
- **Seeding recipe** (practitioner and engineering inference; table names vary by ECU family and need per-definition XDF/A2L mapping):
  - **Optimum spark table (ME7 `zwopt`-type, GM "MBT spark", generic SAopt).** Gives the MBT phasing target per (rpm, load). Fit the Wiebe burn-rate multiplier so the twin's MBT matches it (MethodsX method).
  - **Ignition-efficiency curve (fMsa / ME7 `etazw`-type).** Gives torque loss versus retard. It must be reproduced by the twin's cycle model: retard the twin's spark and compare its torque ratio against the table. This is a **free consistency check** of the combustion model with no logs needed.
  - **Knock-limited / base spark table.** Where the base spark is less than optimum at high load, the gap is the OEM's measured knock limit at its reference octane and IAT. This gives an initial knock-induction-time multiplier. Knock-retard logs then refine it.
  - **VE/MAF/charge model tables (ME7 `KFPRG`/`KFURL`-style, GM VE, Ford/Subaru MAF transfer).** Air-charge prior.
  - **Injector flow and dead-time tables.** Fuel delivery and duty prediction.
  - **Friction/loss torque table.** FMEP prior.
  - **Component protection: EGT model, lambda-for-component-protection, max load/boost.** Twin predicts when the real ECU will enrich or pull torque.
- **Unknown fuels.** The OEM calibration is characterised at a specific fuel. Seeds should carry an "OEM reference fuel" tag, and octane changes should apply only through the knock model.
- **Licensing.** This approach needs only reading map data, not running firmware. For an independent product it is the least legally fraught use of the ROM (see §4).

### Gaps
- Bosch internal definitions of `etazwb`, `zwopt`, `mdmin` were not confirmed from a primary source in this session. The SAE 980801 full text and FR (Funktionsrahmen) documents were not read.
- No source quantified how well OEM torque-model tables match true dyno torque on modified engines.

---

## 4. ECU strategy emulation: generic re-implementation vs firmware emulation vs AUTOSAR vECU

### Takeaway
There are three routes:
- **(a) Re-implement known strategies generically**: ME7-style torque structure, GM airflow/VE, speed-density, alpha-N. This is feasible, cheap and legally clean, and is the industry's own Level-0 (model-in-the-loop) approach.
- **(b) Emulate the actual binary**: an instruction-set emulator plus modelled peripherals. Academic tools have now rehosted real automotive ECU firmware across C166, V850, RH850 and SH-2A. None has demonstrated a running engine-control loop, and peripheral modelling (timers, ADC, crank/cam capture) is the hard, per-ECU part. This is high cost, and legally grey, outside the DMCA §1201 vehicle-modification exemption.
- **(c) AUTOSAR/OEM vECUs (Levels 1–4)**: these require OEM source or binaries and toolchains (dSPACE VEOS, ETAS). They are not available to an independent aftermarket product.

### Cited Findings
- **vECU abstraction levels.** These follow a standard (prostep ivip / SmartSE, per secondary sources) — [NI vECU abstraction levels](https://ni.github.io/stl-model-framework-documentation/topic/vecu-abstraction-levels.html); [DVConEU 2025 paper 128](https://dvcon-proceedings.org/wp-content/uploads/DVConEU_2025_paper_128.pdf).
  - **Level 0:** pure functional model (MiL; Simulink or high-level code, no production code).
  - **Level 1:** production application software compiled for the host PC, with basic software stubbed.
  - **Level 2:** application software on virtualised AUTOSAR basic software or a simplified OS, with buses and memory simulated functionally.
  - **Level 3:** target-compiled production binary on an instruction-set simulator (e.g. Infineon AURIX), validating timing, memory and compiler behaviour.
  - **Level 4:** full system virtualisation, with ISS plus peripheral digital twins (timers, ADCs) for closed-loop testing.
  - The NI page itself does not name the standard.
- **dSPACE VEOS.**
  - VEOS runs function models, V-ECUs, buses and vehicle models on a PC with deterministic simulation.
  - It accesses V-ECUs through **A2L (ASAP2) files, the same format used for real ECUs**.
  - V-ECUs embed an **XCP-on-Ethernet** service, so INCA/CANape can measure and calibrate the running simulation.
  - VEOS 2024-A adds FMUs with internal XCP per FMI-LS-XCP.
  - Sources: [MathWorks Connections: dSPACE VEOS](https://ch.mathworks.com/products/connections/product_detail/dspace-veos.html); [dSPACE VEOS 2024-A](https://www.dspace.com/en/pub/home/news/dspace-release-2024-a/veos-2024-a-.cfm).
- **INCA/CANape against virtual ECUs (older).** A 2012 Daimler/Synopsys presentation describes connecting INCA or CANape to a virtual ECU via XCP to "tune characteristics online" — [Synopsys/Mercedes presentation](https://origin-www.synopsys.com/content/dam/synopsys/verification/presentations/mbenz-chip-simulation-automotive.pdf).
- **MetaEmu (Chen, Thomas, Garcia; ACM CCS 2022).**
  - **Method:** synthesises architecture-agnostic emulators from **Ghidra SLEIGH** specifications. Ghidra supports about 28 processor families. MetaEmu is written in Rust (about 40 kLOC).
  - **Rehosted ECUs:**
    - Renault body control module (V850E2);
    - VW Passat instrument cluster (C166);
    - Land Rover Discovery telematics unit (RH850);
    - Range Rover Evoque telematics unit (SH-2A).
  - **Peripherals:**
    - symbolic execution bypasses peripheral status-check loops;
    - declarative "universal" peripheral models, e.g. compare-match timers;
    - a manually modelled RH850 CAN controller;
    - an interrupt framework for timer-driven task switching.
  - **Performance:** 271 ms versus Unicorn's 385 ms on a 1M-instruction benchmark. Unicorn was about 20× slower with hooks.
  - **Scope gaps:** QEMU/Unicorn do not support these automotive ISAs. **No engine ECU and no TriCore/PowerPC target is reported, and no engine-control loop was run.**
  - Sources: [ar5iv MetaEmu](https://ar5iv.labs.arxiv.org/html/2208.03528); [arXiv 2208.03528](https://arxiv.org/pdf/2208.03528).
- **NOTHORG (ACM, 2025).** A QEMU-based ECU "digital twin" for security testing, focused on Linux-based automotive ECU firmware, not engine controllers — [ACM DOI 10.1145/3736130.3764512](https://dl.acm.org/doi/10.1145/3736130.3764512) (search snippet).
- **Unicorn maintenance.** Unicorn is a QEMU fork; its maintainers report difficulty keeping it in sync because of QEMU's monolithic design — [Icicle paper, arXiv 2301.13346](https://arxiv.org/pdf/2301.13346).
- **NefMoto ME7 tooling.**
  - The open-source NefMoto tools (C# flasher/logger over KWP2000 and C167 boot mode, plus a MiniMon-based EEPROM tool) work on **real hardware**.
  - The search found **no open-source ME7 firmware emulator or ME7 torque-model emulation project**.
  - Sources: [NefMoto open source GitHub](https://github.com/NefMoto/NefMotoOpenSource); [nefariousmotorsports forum EEPROM thread](http://nefariousmotorsports.com/forum/index.php?topic=18686.30).
- **Legal (US).**
  - The DMCA §1201 exemption at **37 CFR 201.40(b)(13)** covers circumvention of TPMs on vehicle software where "a necessary step to allow diagnosis, repair, or lawful modification of a vehicle". The October 2024 Ninth Triennial rulemaking reaffirmed it.
  - A new exemption, **201.40(b)(14)**, covers owners and their agents accessing, storing and sharing vehicle operational data.
  - Renewal petitions for the **2027** cycle are on file.
  - The exemptions **do not cover trafficking in circumvention tools**, and Auto Innovators argue they do not let third parties sell commercial circumvention services.
  - Sources: [Copyright Office 2027 renewal petition, MEMA](https://www.copyright.gov/1201/2027/petitions/renewal/Renewal-Pet-Vehicle-Repair-MEMA.pdf); [Auto Care Association, Nov 2024](https://www.autocare.org/news/blog/advocacy-in-action/post/aina/2024/11/01/new-exemption-to-digital-millennium-copyright-act-broadens-protection-for-vehicle-data-access); [Auto Innovators opposition](https://www.copyright.gov/1201/2024/comments/opposition/Class%207%20-%20Opp'n%20-%20Alliance%20for%20Automotive%20Innovation%20(Auto%20Innovators).pdf); [CRS R48131](https://sgp.fas.org/crs/misc/R48131.pdf).

### Inferences
- **(a) Generic strategy library: recommended as the core.**
  - Implement a small set of parameterised strategy templates that read the user's ROM tables via XDF/A2L-style definitions:
    - Bosch torque-structure (driver demand → torque request → charge/spark path, ignition efficiency, torque limiters);
    - GM-style airflow (VE plus MAF blend, dynamic airflow);
    - plain speed-density;
    - alpha-N;
    - MAF-based (Subaru/Ford/Nissan style).
  - This is a Level-0 vECU in the prostep/NI taxonomy.
  - It is feasible for a small team, runs in the browser, and needs no firmware code execution.
  - Fidelity is limited by how faithfully each template mirrors the real code paths. Torque-limiter interactions and undocumented adaptations will be approximate, so label it accordingly.
- **(b) Firmware emulation: R&D track only, if at all.**
  - Cost: per-ECU peripheral work.
    - Crank/cam capture timers (e.g. TriCore GTM, C167 CAPCOM) must be driven from the twin's crank angle.
    - ADCs must be fed from the twin's MAP/IAT/O2.
    - Output-compare/injector and ignition drivers must be read back.
  - MetaEmu-class tools cover C166 and a few others, but not TriCore. Most current ECUs (Bosch MED17/MG1, Continental SIMOS) are TriCore/AURIX, and Ghidra does have a TriCore SLEIGH module.
  - Possible narrow win: a C167 (ME7) emulator exists in principle (Ghidra supports C166 and MetaEmu rehosted a C166 cluster), and ME7 is a hugely popular tuning platform.
  - Legal: running the user's own dumped binary locally for "lawful modification" plausibly falls under 201.40(b)(13). Distributing firmware, or tools that defeat checksums/security access, is riskier. This product question needs counsel, not research.
- **(c) AUTOSAR / OEM vECUs: not available to an independent product.**
  - They need OEM source or target binaries plus licences (VEOS, ETAS).
  - What is worth copying is the **interface**: expose ECU Lab's emulated ECU through A2L plus XCP-like measurement and calibration semantics. Tuners would then see familiar "measure/calibrate" concepts, and the twin could later be driven by standard tools.

### Gaps
- No primary source was found on Bosch ME7/MED17 firmware emulation attempts, or on any aftermarket product that runs real engine-ECU binaries in simulation.
- ETAS ISOLAR-EVE and ETAS COSYM specifics were not retrieved.
- Non-US legal position (EU Software Directive interoperability exception, Copyright Directive) not researched.

---

## 5. Behaviours pros need predicted, and supporting models

### Takeaway
The published literature directly supports a few model elements:
- the torque structure (spark/lambda efficiency, pumping, friction);
- knock onset and KLSA;
- EGT within ECU-capable 0D models;
- wall-wetting for transient lambda;
- SAE J1349 ambient correction;
- a peak-pressure cap as a hard limit.

Many other behaviours on the list are control-logic emulation problems (torque limiters, rev limit, component protection) rather than physics: boost-control overshoot, idle, cold start, heat soak.

### Cited Findings
- **Torque request and limiter structure.** Brake torque = inner torque × lambda efficiency × spark efficiency − pumping − friction. This is the structure through which torque limiters and spark-retard torque reductions act — [MathWorks SI torque structure](https://it.mathworks.com/help/autoblks/ug/si-engine-torque-structure-model.html).
- **Transient fuelling (wall wetting).**
  - Curtis, Aquino, Trumpy & Davis (SAE 961186, 1996) built a quasi-dimensional port and cylinder wall-wetting model. It predicts transient A/F excursions and was validated on a 1.6 L I4 and a 5.4 L V8 — [SAE 961186](https://saemobilus.sae.org/papers/a-new-port-cylinder-wall-wetting-model-predict-transient-air-fuel-excursions-a-port-fuel-injected-engine-961186) (older).
  - An "easily tunable" PFI wall-wetting model exists in SAE 2004-01-1461 — [SAE 2004-01-1461](https://saemobilus.sae.org/content/2004-01-1461) (older).
  - Earlier work includes Aquino SAE 880691 (cold transient A/F) and Kay SAE 780944 (manifold fuel film).
- **Peak-cylinder-pressure limit as a constraint.** MethodsX 2025 used a **95 bar** peak-pressure cap as the limiting constraint for hydrogen remapping, in place of knock — [MethodsX 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12151240/).
- **Knock limit definition.** KLSA is the spark at which about 2–3% of cycles knock, so knock is a statistical threshold — [Methanol Livengood-Wu calibration, 2024](https://www.sciencedirect.com/science/article/pii/S2666052024000165) (snippet).
- **SAE J1349 ambient correction.**
  - Reference conditions: **99 kPa dry air, 25 °C**.
  - The common NA formula is CF = 1.180·(99/Pd)·√((T+273)/298) − 0.18.
  - The 2004 revision states validity for **15–35 °C** and **90–105 kPa** dry air pressure.
  - Turbocharged engines use a separate correction; its exact form was not verified.
  - Sources: [AJ Design J1349 calculator](https://ajdesigner.com/dyno-correction-factor/); [wahiduddin.net](https://wahiduddin.net/calc/calc_hp_dp.htm); [SAE J1349 listing](https://sae.org/standards/content/J1349_198012/?PC=DL2BUY) (third-party restatements; standard is paywalled).
- **Altitude and extreme ambients.** HiL virtual calibration work says operation at high altitude and high temperature "can be calibrated with minimal effort" — a key value of a twin — [ResearchGate, HiL virtual calibration of an off-road diesel](https://www.researchgate.net/publication/357895736_Towards_a_Powerful_Hardware-in-the-Loop_System_for_Virtual_Calibration_of_an_Off-Road_Diesel_Engine).

### Inferences
- **Prediction-target priority for a pro-facing twin.** Ordered by value × predictability (engineering inference):
  1. Air charge, boost target achievement and injector duty. Well observed and physics-dominated. Duty = required fuel ÷ injector flow at the actual rail ΔP; flag above about 85–90%. Fuel-pressure drop needs a pump-flow model or a log.
  2. Lambda achieved versus commanded, steady state.
  3. Spark-limited torque via the ignition-efficiency curve.
  4. Knock margin in CAD to the calibrated induction-time threshold, shown as a band.
  5. EGT/turbine inlet temperature, from the cycle's exhaust enthalpy plus a calibrated heat-loss factor; mirror the OEM EGT model where present.
  6. Peak cylinder pressure and rod/bearing load, using the cycle model's pressure trace plus reciprocating inertia. Directly useful to engine builders: show PCP against a user-entered piston/rod limit.
  7. ECU interventions: torque limiters, component-protection enrichment, rev limiter, boost-cut. These come from strategy emulation (§4a).
  8. Transient: boost spool/overshoot (wastegate PID emulation plus turbo inertia) and tau-X wall wetting. These need transient logs to identify.
  9. Cold start, idle stability and heat soak: lowest predictability; flag as qualitative.
- **Ambient correction both ways.** Apply J1349 to logged pulls before fitting, and the inverse to predictions, so users can ask "what at 1500 m and 35 °C?". The twin's own physics (air density into the VE model, compressor pressure ratio limits) is more accurate than J1349 for turbo engines and should be preferred. Show J1349-corrected numbers only for dyno-sheet comparability.

### Gaps
- No published accuracy figures were found for EGT prediction from 0D models against thermocouple data (Gottorf 2021 gives none on the abstract).
- No sources retrieved on boost-control overshoot modelling, idle-stability modelling or heat-soak models.
- Rod/bearing load and PCP structural limits for aftermarket parts: no source retrieved.

---

## 6. Validation methodology: proving trustworthiness to professionals

### Takeaway
The literature's validation norm is held-out comparison against bench data (steady-state and transient), with torque errors of about ≤5% reported. For a tuner product, the most persuasive protocol is **predictive back-testing**: calibrate on the log before a tune change, predict the pull after it, then compare. No open benchmark dataset of engine dyno data with ECU logs was found.

### Cited Findings
- **Held-out validation is the norm.**
  - Calibrated models are validated on data not used for fitting. The 2026 SI study reports torque < 5% on a held-out test set — [MDPI Energies 19:1969](https://doi.org/10.3390/en19081969) (snippet).
  - Gottorf 2021 compared virtual-calibration maps against a conventional calibration built from all bench data — [SAE 03-14-04-0032](https://saemobilus.sae.org/articles/lean-approach-virtual-calibration-using-hardware-loop-electronic-control-unit-ecu-capable-engine-simulation-03-14-04-0032).
- **Steady-state plus transient validation.** Real-time FRMs are validated against both steady-state and transient test data before being trusted in virtual test cells (Volvo Penta VIRTEC) — [SAE 2018-01-0874](https://saemobilus.sae.org/content/2018-01-0874).
- **Dyno repeatability.** Performance Trends' Dyno DataMite estimates the previous run's performance so back-to-back repeatability can be checked. Repeatability is the noise floor against which any model error should be judged — [Performance Trends Dyno DataMite](https://performancetrends.com/dtm-dyno.htm).
- **Chassis-dyno bias.** Chassis-dyno losses bias derived coefficients relative to on-road tests, so the measurement platform must be recorded — [NREL 67699](https://nrel.gov/docs/fy17osti/67699.pdf).

### Inferences
- **Back-test protocol for ECU Lab** (recommended):
  1. **Calibrate:** user uploads ROM A and logs on ROM A; the twin is identified.
  2. **Predict blind:** user uploads ROM B, the planned change; the twin predicts boost, lambda, knock retard, IAT, EGT and torque (from acceleration) per rpm bin, with bands.
  3. **Score:** after flashing, upload logs on ROM B. Report MAPE and bias per channel, and the fraction of observations inside the 90% band (calibration of the uncertainty).
  4. Build an internal leaderboard of back-tests per engine family. Publish aggregate error statistics, e.g. "boost RMSE 0.08 bar, lambda RMSE 0.015, n = 120 tune changes on EA888". That is the credibility asset pros will look for.
- **Correlation views.** Predicted-versus-measured scatter with a 1:1 line, residual-versus-rpm plots, and per-channel error histograms. Always overlay dyno/log repeatability (spread of back-to-back pulls on the same tune), so users can see when model error approaches measurement noise.
- **Fingerprint test.** ECU Lab's existing fingerprint test protects reproducibility of the physics. Back-test datasets with anonymised logs could become a second regression suite: "prediction error must not get worse".

### Gaps
- **No open benchmark dataset** pairing engine dyno data with ECU logs and ROMs was found in this session. Candidate sources worth checking later: EPA's published benchmarking data (ALPHA engine maps), and university dyno datasets.
- No industry-standard acceptance criterion for "virtual calibration accuracy" was found (e.g. an SAE recommended practice).
