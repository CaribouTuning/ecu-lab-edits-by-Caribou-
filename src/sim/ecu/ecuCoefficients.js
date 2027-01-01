/**
 * Empirical numbers the engine management layer runs on — the ECU's counterpart to
 * `COEFF` in src/sim/coefficients.js, kept to the same rule: every number that is a
 * judgement rather than a definition lives here, with what it represents.
 *
 * A separate object rather than more `COEFF` keys because the two are verified
 * differently. `COEFF` drives every result the app has always produced and the
 * behavioural fingerprint pins it, key for key. Nothing here can reach a result unless
 * an ECU context is in play, and the ECU layer is proved instead by its own tests: the
 * default calibration reproduces the original model exactly, and each of these numbers
 * has a physical consequence a test checks (tests/ecu.test.js).
 *
 * Unit conversions, published formulas (the standard atmosphere, Paschen-style
 * breakdown, the thermistor beta model) and parts catalogues are not here: those are
 * definitions or data, and they sit, documented, beside the code that uses them.
 */

export const ECU_COEFF = Object.freeze({
  // ---- Port wall film (fuelFilm.js; the X-tau model, Aquino SAE 810494, whose paper we could
  // not open). X is the share of each injection that lands on the port wall, tau how long the
  // film takes to evaporate back, s. The four curves are the ones in rusEFI's
  // firmware/controllers/algo/defaults/default_fuel.cpp, which says they are "derived from the
  // GM factory tune for a gen3 LS engine": X and tau on coolant temperature, each times a curve
  // on manifold pressure. They are a calibration of a real engine, not a measurement of its film.
  // A check from elsewhere: Hendricks and Sorenson's 1.1 L Ford fits tau 0.25 s and X 0.2 near
  // 45 kPa and 3,380 RPM (mean value modelling paper, TU Eindhoven copy, scanned text); these give
  // X 0.18 and tau 0.5 s there. That engine sprays above the throttle, so only the size compares.
  FILM_ECT_C: [-40, -20, 0, 20, 40, 60, 80, 100],
  FILM_X_ECT: [0.73, 0.66, 0.57, 0.46, 0.38, 0.31, 0.24, 0.19],
  FILM_TAU_ECT_S: [1.45, 1.30, 1.17, 1.05, 0.90, 0.82, 0.75, 0.70],
  FILM_MAP_KPA: [10, 20, 30, 40, 50, 60, 70, 80],
  FILM_X_MAP: [0.21, 0.40, 0.60, 0.79, 0.85, 0.90, 0.95, 1.00],
  FILM_TAU_MAP: [0.38, 0.55, 0.69, 0.86, 0.90, 0.95, 0.97, 1.00],
  // Engine speed: air moving over the film carries its vapour off, faster as it moves faster.
  // Mass transfer in a pipe goes with flow to about the 0.8 power; only part of the film dries
  // that way (the rest boils off a hot valve), so this is half that. ESTIMATE, as is the speed
  // the GM figures are taken to hold at.
  FILM_REF_RPM: 2000,
  FILM_TAU_RPM_EXP: 0.4,
  FILM_TAU_RPM_MIN: 0.5,
  FILM_TAU_RPM_MAX: 1.6,
  // Ethanol. Gasoline has light ends that flash off a cold wall; ethanol boils at one temperature,
  // 78 °C, and takes about 2.5 times the heat to evaporate, so more of it stays as film and it
  // goes slower, far more so on a cold port. That E85 needs its own X and tau is in Ford's
  // US 8,042,518, which makes both depend on ethanol content but prints no numbers. The sizes
  // here are ESTIMATES: added share for pure ethanol, warm, and the extra fully cold.
  FILM_X_ETHANOL_WARM: 0.35,
  FILM_X_ETHANOL_COLD: 0.35,
  FILM_TAU_ETHANOL_WARM: 0.5,
  FILM_TAU_ETHANOL_COLD: 1.0,
  FILM_WARM_C: 80,
  FILM_COLD_SPAN_C: 100,
  // Bigger injectors: fewer, larger holes and bigger drops, which follow the air round the bend
  // less well and hit the wall. X grows as the flow over the factory injector's to this power.
  // ESTIMATE: a doubled injector lands about a fifth more.
  FILM_X_INJECTOR_EXP: 0.3,
  /** The most of an injection that can land on the wall. */
  FILM_X_MAX: 0.9,
  // A direct-injected engine has no port wall to wet: its spray goes into the cylinder
  // and only what reaches the piston crown and liner films, mostly when cold. The share
  // of the port's film it keeps is a modelling choice; that DI needs far less transient
  // enrichment than port injection is the well-established part.
  FILM_DIRECT_SHARE: 0.25,

  // ---- Cold fuel. In a cold engine only the light ends of gasoline vaporise in time to
  // burn; the rest goes through as liquid. That is what warm-up and cranking enrichment are
  // for (Heywood, §7.2 and §7.6): each is the extra fuel needed, percent per °C below warm, to
  // keep the vapour near stoichiometric. Set so a factory-style warm-up curve (about 30% at
  // 0 °C) and cranking pulse (three to four times the warm one) burn slightly rich.
  COLD_FUEL_WARM_C: 80,
  COLD_FUEL_RUN_PCT_PER_C: 0.34,
  COLD_FUEL_CRANK_PCT_PER_C: 1.5,

  // ---- Charge heating. Slow-moving air picks up heat from the hot manifold and ports: at idle
  // the charge sits well over halfway from the intake temperature to the coolant's, at full
  // flow hardly above the intake's. GM's speed-density calibrations blend the two sensors by
  // airflow for the same reason (the charge temperature bias table).
  CHARGE_HEAT_SHARE: 0.7,
  /** Airflow per litre of engine over which that share fades to a third, g/s. */
  CHARGE_HEAT_FLOW_GPS_L: 6,

  // ---- Charging system. A 120 A alternator at about 2.8× crank speed: nothing below
  // its cut-in, rising exponentially to its rating (about half at a hot idle).
  ALT_RATED_A: 120,
  ALT_CUT_IN_RPM: 350,
  ALT_RISE_RPM: 650,
  /** Mechanical-to-electrical efficiency of the alternator. */
  ALT_EFFICIENCY: 0.55,
  /** Regulated voltage with no load, and how far it droops per amp drawn. */
  ALT_REGULATED_V: 14.2,
  ALT_DROOP_V_PER_A: 0.004,
  /** Battery voltage once the alternator cannot keep up, and its fall per amp of deficit. */
  BATTERY_DEFICIT_V: 12.5,
  BATTERY_SAG_V_PER_A: 0.015,
  BATTERY_REST_V: 12.6,
  BATTERY_CRANKING_V: 10.2,
  /** Electrical loads, amps: the car itself, headlights and blower, the A/C clutch and fan. */
  // Fuel pump, coils, injectors, sensor heaters, the ECU itself and the cluster.
  LOAD_BASE_A: 35,
  LOAD_LIGHTS_A: 45,
  LOAD_AC_A: 16,

  // ---- What else a running engine turns in a car, N·m at the crank, near constant with speed.
  // Steering pump, no steering: owners measured about 200 W at 850 RPM and 500 W at 2000
  // (ecomodder.com, thread 32895), 2.2-2.4 N·m at both.
  STEERING_PUMP_NM: 2.4,
  // The gearbox in neutral, warm. ESTIMATES: a manual's input shaft and layshaft in oil; an
  // automatic's fluid pump at idle line pressure with its converter and open clutches.
  GEARBOX_MANUAL_NM: 2.5,
  GEARBOX_AUTO_NM: 7,

  // ---- Cranking.
  /** Friction mean effective pressure at cranking speed, Pa — cold rings and bearings. */
  CRANKING_FMEP_PA: 1.3e5,
  /** Manifold pressure while cranking, as a fraction of atmospheric: barely pumping. */
  CRANKING_MAP_FRAC: 0.92,
  CRANKING_MAP_FALL_PER_KRPM: 0.3,
  CRANKING_MAP_MIN_FRAC: 0.6,
  CRANKING_MAP_MAX_FRAC: 0.95,

  // ---- Cam phasers.
  /** Oil pressure at which a phaser has its full rate, kPa. */
  PHASER_FULL_OIL_KPA: 180,
  /** How fast a locked phaser returns to its pin, per second of the gap. */
  PHASER_LOCK_RETURN_PER_S: 8,
  /** How far past its end stops a phaser can overshoot, degrees. */
  PHASER_OVERTRAVEL_DEG: 5,

  // ---- Idle and overrun.
  /** Idle-valve travel the controller may use, percent. */
  IDLE_AIR_MIN_PCT: 0.1,
  IDLE_AIR_MAX_PCT: 15,
  /** Air each cycle takes on the overrun, as a share of the idle's: set to hold about 17-23 kPa,
   *  the 23-25 inHg a vacuum gauge shows on a shut throttle. ESTIMATE. */
  COAST_AIR_SHARE: 0.6,
  /** Above this the ECU is coasting, not idling. */
  IDLE_CAPTURE_RPM: 2000,
  /** Below this idle spark control acts; above it (throttle shut) overrun retard does. */
  IDLE_SPARK_MAX_RPM: 1600,
  /** Share of the anti-stall kick applied per 50 ms step. */
  ANTISTALL_STEP_SHARE: 0.25,

  // ---- Limiters and protections.
  /** Spark retard at the top of a retard-style soft limiter window, degrees. */
  LIMITER_RETARD_DEG: 15,
  /** A boost cut this large means "no boost at all". */
  BOOST_CUT_ALL_PSI: 99,
  /** The most boost the stacked protections may take out before cutting it all. */
  BOOST_CUT_STACK_MAX_PSI: 30,
  /** Each torque-limiting protection step closes the throttle to this share of before... */
  PROTECT_THROTTLE_STEP: 0.85,
  /** ...and never below this share of the driver's request. */
  PROTECT_THROTTLE_MIN: 0.5,
  /** The throttle-cut limiter never closes the blade further than this share. */
  THROTTLE_CUT_MIN: 0.15,
  /** Component protection only counts as acting past this much enrichment, percent. */
  EGT_ENRICH_DEADBAND_PCT: 0.25,
  /** How long a lean reading must last before lean protection acts, s. */
  LEAN_CONFIRM_S: 0.3,
  /** How long after any fuel cut before the wideband is trusted again, s. */
  CUT_SETTLE_S: 0.4,
  /** How long low oil pressure must last before the fuel is cut, s. */
  OIL_CONFIRM_S: 0.5,
  /** How long knock must stay away before the high-det map is dropped, s. */
  HIGH_DET_QUIET_S: 10,
  /** Protective retard rates, degrees per second, and the ceiling. */
  LEAN_RETARD_RATE_DEG_S: 20,
  LEAN_RETARD_MAX_DEG: 20,
  TORQUE_RETARD_RATE_DEG_S: 30,
  TORQUE_RETARD_MAX_DEG: 30,
  // LIVE's slow torque path: how fast the wastegate takes boost out while torque is over the limit or
  // spark is holding it, how fast it gives it back, and the share under the limit it waits for. ESTIMATES.
  TORQUE_BOOST_CUT_PSI_S: 4,
  TORQUE_BOOST_RECOVER_PSI_S: 1,
  TORQUE_BOOST_SLACK: 0.02,
  TORQUE_RETARD_RECOVER_DEG_S: 15,
  /** Component-protection enrichment added and removed, percent per second. */
  EGT_ENRICH_RATE_PCT_S: 10,
  EGT_ENRICH_DECAY_PCT_S: 5,
  /** Exhaust temperature as the ECU's model follows it, s. */
  EGT_FILTER_S: 0.3,
  /**
   * How fast a dyno pull sweeps, RPM per second: an inertia dyno in fourth gear runs
   * 300-600. Turns a nitrous controller's progressive ramp, set in seconds, into RPM.
   */
  DYNO_SWEEP_RPM_PER_S: 500,
  /** Where a nitrous bottle heater's thermostat holds the bottle: 85 °F, about 920 psi. */
  N2O_HEATER_SET_K: 302.59,
  /** Temperature of the air a fuel-cut event pumps through, above charge temperature, °C. */
  CUT_AIR_RISE_C: 150,
  /**
   * Manifold temperature rise when a full charge of unburned mixture lights in the
   * exhaust manifold, °C averaged over the events that did it. The reason a spark-cut
   * limiter pops and bangs and a fuel-cut one goes quiet.
   */
  AFTERBURN_RISE_C: 260,

  // ---- Live engine hardware.
  /**
   * Crank, flywheel, clutch and accessories turning together: kg·m² for any engine, plus so
   * much per litre. A 350Z's parts by weight: its stock flywheel, 28-31 lb (motoiq.com, z1motorsports.com,
   * Exedy NF04), at a 0.11 m radius of gyration is 0.16; cover and disc about 0.07, crank 0.04,
   * damper, cams and belt drive 0.03 (ESTIMATES): 0.30 for 3.5 L. It was 0.25, which spun a stock
   * V6 as fast as Lexus quotes for the LFA (idle to 9000 RPM in 0.6 s).
   */
  INERTIA_BASE: 0.15,
  INERTIA_PER_L: 0.042,
  /** Starter stall torque at the crank, Nm, and the crank speed it can no longer push past. */
  STARTER_STALL_NM: 180,
  STARTER_FREE_RPM: 330,
  /** Engine speed at which the ECU counts the engine as running. */
  RUNNING_RPM: 450,
  /** Slowest speed LIVE solves a running engine's cycle at, RPM: under any engine's idle. */
  CYCLE_MIN_RPM: 450,
  /** Intake plenum and runner volume as a multiple of displacement — a typical production
   * manifold. Sets how fast manifold pressure follows the throttle. */
  PLENUM_TO_DISPLACEMENT: 1.4,
  /** The same, behind individual throttles: only the short runners and the ports. ESTIMATED, as
   * about 150 mm of 45 mm pipe per cylinder on the 2.6 litre RB26DETT. */
  ITB_VOLUME_TO_DISPLACEMENT: 0.55,
  /** A/C compressor torque at the crank when the clutch is engaged, Nm. */
  AC_NM: 11,
  /** Oil pump: kPa per 1000 RPM hot, and relief pressure. */
  OIL_KPA_PER_KRPM: 95,
  OIL_RELIEF_KPA: 520,

  // ---- Boost control.
  /** Integrator clamp, duty percent. */
  BOOST_INTEGRAL_LIMIT_PCT: 60,
  /** The boost target the ECU guesses its IAT from, as a share of the curve's peak. */
  IAT_GUESS_BOOST_SHARE: 0.8,

  // ---- Knock sensing. Valvetrain noise at the sensor, volts: a floor plus a term in
  // RPM² (valve closing velocity), scaled by spring stiffness and cam duration.
  KNOCK_NOISE_FLOOR_V: 0.05,
  KNOCK_NOISE_V: 0.25,
  KNOCK_NOISE_REF_RPM: 6000,
  KNOCK_NOISE_REF_SPRING: 50,
  KNOCK_NOISE_REF_CAM_DEG: 210,
  KNOCK_NOISE_CAM_SPAN_DEG: 150,
  /** Knock signal per degree past the limit, volts per bar of peak pressure. */
  KNOCK_SIGNAL_V_PER_BAR: 0.012,
  KNOCK_SIGNAL_MIN_BAR: 15,
  /** Noise peaks against its mean, and the spread over which they cross a threshold. */
  KNOCK_NOISE_PEAK: 1.3,
  /** Event-to-event scatter of that noise on the knock channels, share of its mean. ESTIMATE,
   *  inside the peaks above. */
  KNOCK_NOISE_SCATTER: 0.08,
  KNOCK_NOISE_SPREAD: 0.3,
  /** A factory threshold: this much above the engine's own noise, plus an offset. */
  KNOCK_FACTORY_MARGIN: 1.35,
  KNOCK_FACTORY_OFFSET_V: 0.04,
  /** Peak cylinder pressure the ECU's knock window assumes, bar per kPa of MAP. */
  PEAK_BAR_PER_KPA: 0.62,
  /** How much a logged knock event adds to the running knock count, per degree-second. */
  KNOCK_COUNT_PER_DEG_S: 8,

  // ---- Knock by crank angle and by cylinder (knockSensor.js, liveKnock.js).
  /** The factory's listening window, degrees after TDC. Ecumaster's knock guide starts one about
   * 5-15° after TDC and shows a user's 30° long window from 10°; the length here is an ESTIMATE
   * that lets most of a ring in at high speed. */
  KNOCK_WINDOW_FROM_ATDC: 10,
  KNOCK_WINDOW_LENGTH_DEG: 60,
  /** Where the end gas goes off, degrees after TDC, and how long its ring takes to die to a third,
   * ms. ESTIMATES: near peak pressure, and a few cycles of a 6-7 kHz bore mode. */
  KNOCK_ONSET_ATDC: 12,
  KNOCK_RING_MS: 1,
  /** A longer window lets in more of the valve noise, as its length to this power. ESTIMATE. */
  KNOCK_WINDOW_NOISE_EXP: 0.5,
  /** How much fainter the cylinder at the end of the bank is than the one beside the sensor:
   * 1 / (1 + this). ESTIMATE. That the signal falls with distance is in US
   * 10,774,770, by a search summary; we did not open the patent. */
  KNOCK_DISTANCE_LOSS: 0.5,
  // The perturbations the live engine takes each cylinder's knock limit from, and how near the
  // limit it has to be, and how far it has to move, before it spends the two solves. Numerical
  // choices: tests/live-knock.test.js holds them to the full solve.
  KNOCK_SLOPE_AIR: 0.1,
  KNOCK_SLOPE_HEAT_K: 20,
  KNOCK_SLOPE_HEAT_START: -0.1,
  KNOCK_NEAR_DEG: 6,
  KNOCK_SLOPE_RPM: 250,
  KNOCK_SLOPE_KPA: 6,
  /** At or past this a knock limit means "cannot knock" (KNOCK_UNBOUNDED_BTDC in COEFF). */
  KNOCK_LIMIT_UNBOUNDED_DEG: 80,

  // ---- The O2 sensor's delay (o2Delay.js).
  /** Injection to exhaust: one four-stroke cycle, the 120/N seconds Grizzle and others' "Dual UEGO"
   * paper (University of Michigan) gives a four-cylinder engine, before the pipe. */
  O2_CYCLE_DEG: 720,
  /** Exhaust volume from the ports to the sensor, litres per litre of engine at the port's gas
   * temperature. The long-tube figure is set by a measurement: on a 1971 Volvo B20E (2.0 L) with a
   * wideband after its header, a tuner fitted delay = 0.068 s + 0.1405 s x 120,000 / (MAP kPa x RPM)
   * (msefi.com, "Estimating O2 transport delay"), sensor lag included; tests/live-o2-delay.test.js
   * holds this model to it. It is more than the pipe's own volume (about 1.4) because the gas cools
   * and slows on the way, which is not modelled. A cast manifold and the first of the downpipe is
   * half of it: an ESTIMATE. A Link ECU user logged about 0.6 s at idle (forums.linkecu.com). */
  O2_VOLUME_PER_L: 1,
  O2_VOLUME_PER_L_HEADERS: 2,
  /** A turbine housing and its outlet before the sensor, litres. ESTIMATE. */
  O2_VOLUME_TURBO_L: 0.6,
  /** Exhaust pressure at the sensor, Pa: about atmospheric. */
  O2_EXHAUST_PA: 1.03e5,
  /** The longest delay kept: an engine barely turning passes almost nothing. */
  O2_DELAY_MAX_S: 2,
  /** A wideband's own response, s, first order. ESTIMATE: no datasheet we could open gives the LSU
   * 4.9's; figures quoted second hand run from under 50 ms to under 100 ms. */
  O2_SENSOR_TAU_S: 0.06,

  // ---- The closed loop on it.
  /** Percent of trim per second for each percent of error, per unit of the gain setting. */
  STFT_GAIN_TO_PER_S: 0.05,
  /** Stock gains: slow enough to settle at every preset's idle, where the delay is longest
   * (tests/o2-delay.test.js runs them all). */
  STFT_GAIN_STOCK: 14,
  STFT_P_STOCK: 0.2,
  /** A proportional part above this can set the loop swinging on its own once the delay is longer
   * than the sensor's lag (it must stay under 1). */
  STFT_P_SAFE: 0.5,
  /** Naming a hunting trim: over this long, turning round at least this far, percent. */
  TRIM_HUNT_WINDOW_S: 8,
  TRIM_HUNT_SWING_PCT: 2,

  // ---- Naming a film the ECU has wrong (transientAdvice in fuelFilm.js).
  /** Mixture this far off target on a throttle move, for this many log rows in the last so many
   * seconds, is worth saying. */
  TRANSIENT_MISS_PCT: 8,
  TRANSIENT_ROWS: 3,
  TRANSIENT_WINDOW_S: 10,
  /** The film the wall holds (X times tau) this far from what the ECU's tables make it, as a
   * share, before the tables are named; and before TUNE flags them on a build. */
  FILM_OFF_BY: 0.12,
  FILM_FLAG_BY: 0.25,

  // ---- Cylinder-to-cylinder spread (runner flow and neighbour heat).
  CYL_AIR_END_GAIN: 0.035,
  CYL_AIR_SKEW: 0.012,
  CYL_CHAMBER_MID_K: 7,

  // ---- Injectors and fuel supply.
  /**
   * Shot-to-shot scatter (standard deviation, share of a shot) an injector gains as its opening
   * falls from the shortest it repeats toward nothing. ESTIMATE, sized on one published trace: a
   * set of 2150 cc injectors open about 0.4 ms, which its maker saw begin to vary at 0.557 ms, let
   * the idle AFR swing 11.8 to 13.5, about ±7% (enginelabs.com, on Fuel Injector Clinic). Taken
   * as two standard deviations a quarter of the way below the limit. The makers themselves say
   * there is no practical way to measure single shots.
   */
  SHOT_SCATTER_GAIN: 0.14,
  SHOT_SCATTER_MAX: 0.1,
  /**
   * Dead-time growth as voltage falls: (13.5 / V) to this power, for the 315 cc reference and
   * for any injector below its data sheet's lowest voltage. Ford's published tables grow the
   * same way (M39 is 1.63 times its 13.5 V figure at 10 V; this gives 1.62).
   */
  DEADTIME_VOLT_EXP: 1.6,
  /** Dead-time growth per kPa across the 315 cc reference above its rating. ESTIMATE, near the ID1050x's 0.0004. */
  DEADTIME_PER_KPA: 0.0005,
  /** Below this battery voltage the injector driver no longer switches. */
  INJECTOR_MIN_V: 6,
  /** Open time below which the pintle never reaches full lift, ms, for a BALLISTIC_REF_CC injector. */
  BALLISTIC_OPEN_MS: 0.35,
  /** The injector size BALLISTIC_OPEN_MS describes, cc/min: the stock 315 cc part. */
  BALLISTIC_REF_CC: 315,
  /**
   * How the ballistic region grows with flow rating: open time scales as (cc / ref) to
   * this power. A higher-flow injector has a larger seat and a heavier armature to lift,
   * so it takes longer to reach full lift. ESTIMATE: fitted when every size shared one data
   * sheet, so that 850 cc idles every shipped engine without falling into it. Sizes whose maker
   * publishes a shortest pulse use that instead (`ballisticMs` in injectorData.js).
   */
  BALLISTIC_FLOW_EXP: 0.15,
  /**
   * Factory staging of a port injection kit over direct injection: no port fuel up to
   * this manifold pressure, kPa. A port set brought in at idle runs pulses short enough to
   * be ballistic, which is exactly what staging exists to avoid, so the direct injectors
   * carry everything off boost.
   */
  PORT_STAGE_START_KPA: 100,
  /** Manifold pressure at which the port set reaches its full share, kPa. */
  PORT_STAGE_FULL_KPA: 200,
  /** The share of each cycle's fuel the port set carries once fully staged in, percent. */
  PORT_STAGE_MAX_PCT: 50,
  /**
   * The factory minimum opening of a port kit, ms: a share that would open the port set
   * for less goes to the direct injectors instead. Staging rises from nothing at
   * PORT_STAGE_START_KPA, so just above it the kit would otherwise be asked for slivers
   * of fuel, deep in its ballistic region. Set to clear that region for the largest
   * injector BUILD offers without its maker's own limit (850 cc, 0.406 ms), with room, so a
   * kit of any size is clean on factory staging; a test holds it there.
   */
  PORT_MIN_OPEN_MS: 0.45,
  /** Rail pressure above rating at which a pump's flow would reach zero, kPa. */
  PUMP_PRESSURE_SPAN_KPA: 900,
  PUMP_FLOW_MIN: 0.15,
  PUMP_FLOW_MAX: 1.3,
  PUMP_VOLT_MIN: 0.3,
  PUMP_VOLT_MAX: 1.15,

  // ---- Ignition.
  /** Driver and harness resistance in series with the coil primary, ohms. */
  COIL_HARNESS_OHM: 0.9,
  /** The most a coil can be over-charged past its rated energy. */
  COIL_OVERCHARGE_MAX: 1.2,
  /** Spark breakdown, kV: a base plus a term in gap × pressure^n (Paschen-like). */
  SPARK_BASE_KV: 1.5,
  SPARK_KV_PER_MM: 1.5,
  SPARK_PRESSURE_EXP: 0.85,
  SPARK_MIN_BAR: 0.5,
  /** Breakdown is statistical over about this many kV either side of the ceiling. */
  SPARK_SPREAD_KV: 4,
  /** Compression exponent from intake close to the spark. */
  SPARK_POLYTROPIC_N: 1.3,
  /** Secondary voltage assumed when no coil is described, kV. */
  SPARK_DEFAULT_KV: 45,
  /** Flammability limits, lambda, and how residual gas narrows them. */
  FLAME_LEAN_LIMIT: 1.6,
  FLAME_LEAN_PER_RESIDUAL: 1.2,
  FLAME_RICH_LIMIT: 0.45,
  FLAME_RICH_PER_RESIDUAL: 0.25,
  /** One cylinder's mixture, cycle to cycle on a healthy engine, standard deviation. ESTIMATE:
   *  a wideband on a warm idle wanders about a percent. */
  MIXTURE_SCATTER: 0.015,
  FLAME_LEAN_SPREAD: 0.25,
  FLAME_RICH_SPREAD: 0.15,
  /**
   * Combustion stability (combustionStability.js has the source): the gas-fuel ratio at the
   * stable limit, and the air-fuel ratio at the rich one, where work varies STABLE_LIMIT_COV from
   * cycle to cycle. ESTIMATES: it starts one SPAN inside each limit, grows UNSTABLE_COV_GROWTH
   * times as fast once past it, and tops out at half the work, where the misfires above take over.
   */
  STABLE_GFR_LIMIT: 24,
  STABLE_GFR_SPAN: 2,
  STABLE_RICH_AFR_LIMIT: 9,
  STABLE_RICH_AFR_SPAN: 1,
  STABLE_LIMIT_COV: 0.1,
  UNSTABLE_COV_GROWTH: 3,
  UNSTABLE_COV_MAX: 0.5,
  /**
   * Flooding: the mixture of ALL the fuel in a cranking cylinder, liquid and vapour, under which
   * the plugs wet and stop sparking. A correct start at -15 °C puts in about three times the
   * fuel that burns (lambda about 0.3); no measured threshold was found, so this sits under it.
   */
  FLOOD_LAMBDA: 0.22,
  FLOOD_SPREAD: 0.04,

  // ---- Oil pump.
  OIL_VISCOSITY_REF_C: 90,
  OIL_VISCOSITY_SPAN_C: 38,
  OIL_VISCOSITY_MIN: 0.7,
  OIL_VISCOSITY_MAX: 6,
  OIL_VISCOSITY_EXP: 0.55,
  /** Pressure the pump makes above zero flow — the relief spring's preload, kPa. */
  OIL_BASE_KPA: 15,
  /** Hottest the oil runs with a working cooling system, °C. */
  OIL_MAX_C: 115,
  /** Where coolant settles with the radiator fan failed, °C. */
  COOLANT_FAN_FAILED_C: 135,

  // ---- Dyno fault severities.
  /** Flow left in a weak fuel pump, and oil pressure left with the level low. */
  WEAK_PUMP_HEALTH: 0.55,
  LOW_OIL_HEALTH: 0.25,

  // ---- Closed-loop fuelling on a settled point.
  /**
   * Reading error the trims leave alone, percent. A switching O2 controller walks the mixture
   * a little either side of target for ever; inside this the average is on target.
   */
  TRIM_DEADBAND_PCT: 0.5,

  /** Trims past this are worth a pull log entry, percent: tuners aim for single figures. */
  TRIM_REPORT_PCT: 10,

  // ---- Naming the setup mistake behind a missed mixture (fuelCauses.js). Reporting choices.
  /** A setup error smaller than this is not carried on the point, percent of the fuel. */
  SETUP_ERROR_MIN_PCT: 0.5,
  /** Below this it is not worth an entry, or the blame for a miss, percent. */
  SETUP_CAUSE_MIN_PCT: 1.5,
  /** The share of a miss a setup error must make up to be named as its cause. */
  SETUP_CAUSE_SHARE: 0.2,
  /** Dead time this close to the injector's own is right: finer than its data is given, ms. */
  DEADTIME_TOLERANCE_MS: 0.03,
  /** A short pulse adder this close to the injector's own is right, ms. */
  SHORT_PULSE_TOLERANCE_MS: 0.015,
  /** Fuel error from the injector data worth telling the player on the engine stand, percent. */
  INJECTOR_DATA_NOTE_PCT: 4,

  // ---- Fault codes (faultCodes.js). Every maker sets its own thresholds; these are round
  // numbers in the usual range, chosen for the lesson, and touch nothing the engine does.
  /** How long a test has to keep failing before its code is stored, s. */
  DTC_CONFIRM_S: 2,
  /** Total fuel trim that sets lean or rich, percent; never past nine tenths of the trims' own range. */
  DTC_TRIM_PCT: 25,
  /** Coolant this hot is an overheat, °C: a pressurised system boils a little above it. */
  DTC_OVERHEAT_C: 118,
  /** Past the hard cut by this much is an overspeed, RPM: a cut overshoots it a little. */
  DTC_OVERSPEED_RPM: 300,
  /** Firing events lost, percent. */
  DTC_MISFIRE_PCT: 5,
  /** Boost short of the target by this much, psi, once the turbo has the speed to spool. */
  DTC_UNDERBOOST_PSI: 4,
  DTC_UNDERBOOST_FROM_RPM: 4000,

  // ---- Variable valve lift (airPath.js).
  // CYLINDER DEACTIVATION (deac.js), all estimated.
  /** Gross indicated work per kg of trapped air at lambda 1 and best spark, J, in the ECU's torque model. */
  DEAC_WORK_PER_KG_AIR: 1.06e6,
  /** Room in RPM between switching on and off. */
  DEAC_RPM_HYST: 100,
  /** A whole changeover, s: Audi's own page on the 4.0 TFSI. */
  DEAC_CHANGE_S: 0.3,
  /** Torque lost per degree of retard squared, and the most retard a changeover uses. */
  DEAC_RETARD_LOSS_PER_DEG2: 6e-4,
  DEAC_RETARD_MAX_DEG: 30,
  /** Fuel is cut above this with a VVEL fault set, RPM: Nissan's G37 service manual, EC section. */
  VVEL_FAILSAFE_RPM: 3500,
  /** Load the lift table is read at while cranking, share of full: its low-load rows. */
  VVEL_CRANK_LOAD: 0.3,
  /** How fast the lift motor moves the setting, cam degrees/s. No published figure was found: this
   * estimate crosses the whole range in about 0.3 s, as a DC motor on a ball screw does. */
  VVEL_RATE_DEG_S: 150,
  // ---- GM's high/low-octane blend (knockLearn.js). Read from stock P01 images of OS 12212156
  // in BoredTruckOwner/LS_Based_Engine_Repository (rev aab180f) through that repository's v6
  // TunerPro definition, a community file kept in its "Need Testing" folder (EFILive's B-number
  // is given for each). The window values read the same through the P59 definition for
  // OS 12587603, except the top speed (6400 RPM on its one car image, a 2004 Corvette).
  /** Learning needs at least this manifold pressure (B6213), kPa. */
  KNOCK_LEARN_MIN_KPA: 50,
  /** And an engine speed between these (B6214, B6215), RPM. */
  KNOCK_LEARN_MIN_RPM: 300,
  KNOCK_LEARN_MAX_RPM: 6200,
  /** And coolant and intake air at least this warm (B6216, B6217), °C. */
  KNOCK_LEARN_MIN_ECT_C: 55,
  KNOCK_LEARN_MIN_IAT_C: -40,
  /** Above this much knock retard learning stops (B6218), degrees. */
  KNOCK_LEARN_MAX_RETARD_DEG: 15,
  /** Knock retard has to pass this to move the blend (B6223), degrees: 9 of 11 images, 1° on the others. */
  KNOCK_LEARN_THRESHOLD_DEG: 2,
  /** One step toward the low-octane table (B6225), percent: the commonest of 0.98, 0.49 and 0.29. */
  KNOCK_LEARN_DOWN_PCT: 0.488,
  /** One step back toward the high-octane table (B6224), percent: 9 of 11 images, 0.15 on the others. */
  KNOCK_LEARN_RECOVER_PCT: 0.293,
  /** ASSUMPTION: how often the computer takes a step, s. No source found gives it. */
  KNOCK_LEARN_STEP_S: 0.1,
  // How far the low-octane table sits under the high one by load: between stock LM7, LR4, LQ4
  // and LS6 images (B5913 minus B5914 at 0.24, 0.40, 0.56 and 0.72 g per cylinder, 2000 RPM and
  // up: 0, 2-8, 4-11 and 5-9 degrees), rounded. One 2004 LM7 image has the two tables the same.
  // ASSUMPTION: the grams are put on manifold pressure at 0.0075 g per kPa, a 0.71 L cylinder
  // about 90% full of 25 °C air.
  KNOCK_LEARN_DROP_KPA: [32, 53, 75, 96],
  KNOCK_LEARN_DROP_DEG: [0, 3, 6, 7],

  // ---- Ethanol.
  /** Octane gained from E85 to pure ethanol. */
  ETHANOL_OCTANE_PAST_E85: 2,
});
