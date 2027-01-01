/**
 * LEARN: the guide, how it works.
 *
 * The plain-language guide: forty-five numbered articles, in reading order, from
 * "an engine is an air pump" to the published
 * correlations the engine model implements and the limits it does not cross.
 *
 * It is the only screen in the app with NO state of its own and no store read —
 * every word of it is constant — so it is memoised. That matters here more than
 * anywhere: it is the largest block of markup in the app, the shell re-renders twenty
 * times a second while the engine runs (whichever tab is showing), and without the
 * memo React would walk every article each time to produce exactly the same output. `active` and `onToggle` are its
 * only props, and `onToggle` is stable (see `toggleDashSection` in EcuLab.jsx), so
 * the default shallow comparison is enough.
 */

import { BookOpen } from 'lucide-react';
import React from 'react';

import { BuildSection } from '../../components/BuildSection.jsx';

import { LearnDeep, TryIt } from './LearnDeep.jsx';
import { LearnWeek } from './LearnWeek.jsx';
import { Article, LearnShelf } from './learnShelf.jsx';

import styles from './LearnScreen.module.css';

/**
 * @param {object} props
 * @param {boolean} props.active whether this is HOME's open section
 * @param {(section: string) => void} props.onToggle opens or closes a HOME section
 * @param {string|null} [props.shelf] show only this page's articles (the Learn app's pages, learnShelf.jsx)
 * @param {boolean} [props.bare] the articles alone, without the collapsible section around them
 * @param {() => void} [props.onSandbox] puts SANDBOX's own car back on the bench
 * @returns {React.ReactElement}
 */
function LearnScreenInner({ active, onToggle, shelf = null, bare = false, onSandbox }) {
  const body = (
    <LearnShelf.Provider value={shelf}>
    <div className={shelf ? styles.shelved : undefined}>
      <div className={styles.intro}>The articles: read in order, or dip in. Each explains a piece of what the live engine is doing right now.</div>
      {/* Reading paths: most readers arrive with a question, not a free afternoon. */}
      <div className={styles.paths}>
        <div className={styles.pathsHead}>Where to start</div>
        <div><b className={styles.em}>New to tuning:</b> 1–5, then 12–16, then 42 for the order of work on any car. Article 43 is a week of it, day by day.</div>
        <div><b className={styles.em}>Just fitted a part:</b> 37 and 38, then 40 for a whole job worked through.</div>
        <div><b className={styles.em}>Something is wrong on the dyno:</b> 39, troubleshooting by symptom.</div>
        <div><b className={styles.em}>How the game works it out:</b> 6–11, 26, 34 and 41.</div>
      </div>

      <div className={`${styles.part} ${styles.partFirst}`}>Part 1: Fundamentals</div>
      <div className={styles.partGoal}>After this part you can say what the ECU decides, what VE and lambda are, and why timing makes torque until knock stops it.</div>

      <Article g="how" title="1. The whole thing in one paragraph">
        An engine is an air pump. However much air it swallows decides how much fuel can be burned, and burning fuel is what makes power. The ECU's entire job is to measure the air, add the right amount of fuel, and light it at the right moment. Tuning is adjusting those last two decisions.
        <br /><br />Everything else in this app (cams, turbos, exhaust diameter, compression) exists to change how much air gets in, or how much of that fuel's energy you can safely extract.
      </Article>

      <Article g="engine" title="2. Volumetric efficiency, the master number">
        VE is how completely a cylinder fills compared to its own swept volume. At 100% VE the cylinder takes in exactly its displacement worth of air at the pressure available. Naturally aspirated engines typically peak around 85–100%, and a well-tuned four-valve engine a little over; the peak sits at the RPM where the intake and exhaust tuning line up best, which is also where peak torque lands.
        <br /><br />VE falls off at high RPM because there simply is not enough time to fill the cylinder, and it falls at very low RPM because gas velocity is too low to help. That curve is the shape of your torque curve.
        <br /><br /><b className={styles.em}>Parts that move air change the engine&apos;s real VE.</b> Your AIRFLOW table does not follow by itself: it stays as it was until you correct it from a log. Cam duration slides the peak up or down the RPM range, headers and exhaust add flow up top, bore/stroke ratio biases the whole curve. That is why VE is where hardware becomes visible.
      </Article>

      <Article g="engine" title="3. Lambda, the only mixture number that matters">
        Gasoline burns completely at about 14.7 parts air to 1 part fuel. Divide any AFR by its fuel's stoichiometric ratio and you get <b className={styles.em}>lambda</b>: 1.00 is exactly complete combustion, below 1 is rich, above 1 is lean.
        <br /><br />Lambda matters because it means the same thing on every fuel. E85 is stoichiometric at about 9.8:1, so 12.5:1 means something completely different on E85 than on pump gas, but lambda 0.85 is lambda 0.85 on both.
        <br /><br />Best power is slightly rich, around <b className={styles.em}>lambda 0.87</b>. Under boost tuners usually ask for richer than that (near 0.83), not because it makes more power but because the extra fuel cools the charge and the burn and buys a little knock margin (more on a direct-injected engine, whose fuel evaporates in the cylinder&apos;s own air). Leaner than that under load, exhaust temperature climbs toward its peak near lambda 1, and knock is at its worst on the way there, around lambda 0.90. So a lean pull that does not knock is still a hot one, not a safe one.
      </Article>

      <Article g="engine" title="4. Why timing makes torque, and where it stops">
        Fuel does not explode instantly. It burns over a span of crank rotation. So the spark fires <i>before</i> top dead center, early enough that the burn is half finished just after the piston turns the corner.
        <br /><br />The number that matters is <b className={styles.em}>MFB50</b>, the crank angle where 50% of the fuel mass has burned. Put it about 8–10° after TDC and the pressure rise lands where the crank has leverage. This app targets 8.5°. <b className={styles.em}>MBT</b> (minimum spark for best torque) is not a number looked up in a table. It is simply whatever advance puts MFB50 there for the burn you actually have.
        <br /><br />Too advanced and pressure peaks while the piston is still rising, fighting the crank and cooking the end gas. Too retarded and you are still burning while the piston runs away: wasted energy, hot exhaust. Past MBT you gain almost nothing and risk everything.
        <br /><br />What moves MBT is <b className={styles.em}>burn duration</b>, and the surprise is what does not move it. Burn duration in crank degrees rises only slowly with engine speed: about a quarter more degrees at 7500 RPM than at 1500, where a burn of fixed duration would take five times as many. That is because turbulence scales with piston speed, so the flame speeds up almost as fast as the crank does. The two things a tuner genuinely moves it with are <b className={styles.em}>mixture</b> (fastest a little rich of stoichiometric, and falling away much faster on the lean side) and <b className={styles.em}>residual dilution</b>, which is leftover burned gas from the previous cycle that slows the flame and demands more advance.
      </Article>

      <Article g="engine" title="5. Knock: what actually destroys engines">
        Knock is the end gas (the mixture farthest from the spark plug) igniting on its own before the flame front reaches it. It goes off almost all at once instead of burning across, and the pressure wave rings back and forth in the cylinder: that ringing is the rattle you hear, and it scrubs away the film of cooler gas protecting the piston and ring lands.
        <br /><br />The part most explanations leave out is that knock is a <b className={styles.em}>race against time</b>, not a pressure threshold. At any pressure and temperature the end gas survives for a certain time before lighting itself. Every instant of the cycle uses up a slice of that time, and when the slices add up to one whole survival time, it goes. That is what this app runs: an ignition-delay correlation evaluated every crank angle, accumulated until it reaches 1.
        <br /><br />Two things fall straight out. <b className={styles.em}>Engine speed matters twice.</b> At higher RPM the same crank degrees are fewer milliseconds, so the end gas has less real time to autoignite at identical pressure. And <b className={styles.em}>retard is not purely protective</b>: it lowers peak pressure but drags the burn later, leaving the end gas hot for longer. Usually the pressure drop wins. Not always.
        <br /><br />What buys margin: higher octane, richer mixture, cooler charge, less compression, less boost. But these are not independent knobs being added up. A hot charge at high boost is far worse than "hot" plus "boosted", because both push the same exponential.
        <br /><br /><b className={styles.em}>Where the limit sits.</b> On pump fuel, a 10–11:1 naturally aspirated engine is <i>knock-limited</i> at full throttle through the low and middle revs: it knocks before it reaches best torque (MBT), and only higher up, where each crank degree lasts fewer milliseconds, does MBT come first. This app&apos;s stock V6 on 91 sits about 9° under MBT at 1500 RPM and 3° under at 2500, and reaches it by about 4000. That is why a factory spark table is shaped by its fuel, and why knock control, not bravery, decides the last few degrees.
        <br /><br /><b className={styles.em}>Octane is two numbers.</b> A pump fuel has a Research octane number (RON, a mild lab test) and a Motor octane number (MON, a hotter one); US pumps post their average, (R+M)/2, so 91 is about 96 RON and 86 MON. Which one your engine behaves like depends on how hot its end gas is for its pressure. Kalghatgi&apos;s <i>octane index</i> weighs them: OI = RON − K × (RON − MON). A boosted, intercooled or direct-injected engine runs cooler for its pressure than the RON test, K goes negative, and pump fuel resists knock better than its RON says; at light load, worse. E85&apos;s wide gap between the two (104 and 88) is part of why it shines under boost.
        <br /><br /><b className={styles.em}>Where the fuel is sprayed.</b> A port injector aims at the back of the hot intake valve, and the fuel boils off the metal, barely cooling the air. A direct injector sprays into the cylinder&apos;s own air: measured on the same engine, about 14 °C cooler on gasoline and 49 °C on E85, which is a large part of how direct-injected turbo engines carry 10–11:1 compression on pump fuel where the port-injected turbo engines of the 1990s ran about 8.5:1. BUILD › FUEL SYSTEM sets which one your engine has.
        <br /><br /><b className={styles.em}>How much is too much?</b> A common tuner's rule of thumb treats anything sustained above about 2° of retard as a problem to fix, not an operating point. Zero is the target.
      </Article>

      <div className={styles.part}>Part 2: What the ECU calculates</div>
      <div className={styles.partGoal}>After this part you can follow the ECU&apos;s arithmetic from manifold pressure to injector time to torque, with every symbol in plain words.</div>

      {/* Unnumbered, as it was in the reference build: a key to read the numbered
          articles by, not an article in the sequence. */}
      <Article g="engine" title="Symbol key: plain-English version">
        Read this once and the formulas below stop looking like maths and start looking like a description of what the engine is doing.
        <br /><br /><b className={styles.em}>Air side</b>
        <br /><span className={styles.formula}>MAP</span>: manifold absolute pressure. <i>How hard the air is being pushed toward the cylinder.</i> About 101 kPa is atmospheric; a real warm engine idles at about 30-45 kPa, because the throttle is nearly shut and the engine pulls vacuum (this app&apos;s idle reads low, about 20-25); above 101 means a turbo is pushing. Formulas need it in pascals, so kPa × 1000.
        <br /><br /><span className={styles.formula}>T</span>: charge temperature in <b className={styles.em}>kelvin</b>, not celsius: add 273.15 to your °C. It has to be absolute because at 0 K a gas has no volume; celsius has no such meaning, and the formula would break.
        <br /><br /><span className={styles.formula}>R</span>: the gas constant for air, 287 J/(kg·K). <i>A property of air itself</i>, never a tuning value. It is the same on every engine on earth.
        <br /><br /><span className={styles.formula}>ρ</span> (rho): air density in kg/m³. <i>How much air is actually packed into a given space.</i> Cold, dense air is more oxygen and more possible power, which is why the same car makes more power on a cold night.
        <br /><br /><span className={styles.formula}>VE</span>: volumetric efficiency, as a fraction. <i>How good the engine is at filling its own cylinders.</i> A 95% cell means the cylinder took in 95% of what its volume could hold at that pressure.
        <br /><br /><span className={styles.formula}>V<sub>cyl</sub></span>: swept volume of ONE cylinder in m³ (displacement ÷ cylinders). <span className={styles.formula}>Vd</span>: the whole engine's displacement in m³: a 3.5 L engine is 0.0035 m³.
        <br /><br /><b className={styles.em}>Fuel side</b>
        <br /><span className={styles.formula}>Stoich</span> (stoichiometric ratio): the air:fuel mass ratio at which fuel and oxygen exactly consume each other. <i>A chemical property of the fuel, not a choice:</i> 14.7:1 for gasoline, 9.8:1 for E85.
        <br /><br /><span className={styles.formula}>λ</span> (lambda): measured AFR ÷ that fuel's stoich. <i>How rich or lean you are, expressed so it means the same thing on any fuel.</i> 1.00 is exactly balanced, 0.85 is about 18% more fuel than strictly needed (1 ÷ 0.85) (rich, and where power lives), and 1.10 is lean.
        <br /><br /><span className={styles.formula}>LHV</span>: lower heating value, J/kg. <i>How much energy is in a kilogram of the fuel.</i> Gasoline about 44 MJ/kg, E85 about 29.2 MJ/kg. E85 has less energy per kilogram but you burn far more kilograms, which is why the power comes out similar.
        <br /><br /><span className={styles.formula}>PW</span>: injector pulse width, milliseconds. <i>How long the injector is held open.</i> The ECU does not command fuel; it commands time.
        <br /><br /><b className={styles.em}>Output side</b>
        <br /><span className={styles.formula}>CR</span>: compression ratio: 10.3 means the mixture is squeezed into 1/10.3 of its starting volume.
        <br /><br /><span className={styles.formula}>η</span> (eta): thermal efficiency, a fraction between 0 and 1. <i>The share of the fuel's chemical energy that becomes work instead of heat out of the exhaust.</i> Around 0.35 is typical; most of a fuel's energy genuinely leaves as heat.
        <br /><br /><span className={styles.formula}>MEP</span>: mean effective pressure. <i>The single average pressure that, pushing on the piston for one stroke, would do the same work the real, varying pressure does.</i> It lets engines of different sizes be compared fairly, and comes in three kinds:
        <br /><span className={styles.formula}>IMEP</span>: what combustion produced on the piston
        <br /><span className={styles.formula}>FMEP</span>: what the engine spends on itself: rubbing friction, pumping air past a closed throttle, compressing valve springs
        <br /><span className={styles.formula}>BMEP</span>: what is left and reaches the crank, IMEP − FMEP
        <br />A healthy naturally aspirated engine peaks around 11–14 bar BMEP. Below zero, the engine cannot even pay for its own losses, which is exactly what engine braking is.
        <br /><br /><span className={styles.formula}>MBT</span>: minimum spark advance for best torque. <i>The least advance that still makes maximum power.</i> "Minimum" matters: past MBT you gain nothing and only add knock risk.
        <br /><br /><b className={styles.em}>Two constants that look arbitrary</b>
        <br /><span className={styles.formula}>4π</span> in the torque formula: a four-stroke fires once every <b className={styles.em}>two</b> crank revolutions. Work per cycle is MEP × Vd, and two revolutions is 4π radians, so torque = work ÷ angle = MEP × Vd ÷ 4π. A two-stroke fires every revolution and uses 2π.
        <br /><br /><span className={styles.formula}>120000</span> in the duty-cycle formula: one injection per two revolutions. Two revolutions at N rpm take 2 ÷ (N/60) seconds = 120/N seconds = <b className={styles.em}>120000/N milliseconds</b>. At 7500 rpm that is 16 ms, the injector's whole time budget.
      </Article>

      <Article g="ecu" title="6. The control loop, in order">
        Thousands of times a minute, the ECU runs the same sequence:
        <br /><br />read sensors → calculate cylinder air mass → decide open or closed loop → work out required fuel mass → convert that to an injector pulse width → apply fuel trims → look up ignition timing → check for knock → retard if needed → fire injectors and coils → update learned values.
        <br /><br />Everything you edit in this app is one of the lookups inside that loop. The ECU is not deciding anything creative. It is doing arithmetic against your tables, very fast.
      </Article>

      <Article g="ecu" title="7. Step 1: how much air is in the cylinder?">
        This is the ideal gas law, and it is the foundation of every speed-density calculation:
        <br /><br /><span className={styles.formula}>ρ = MAP ÷ (R × T)</span><br />
        <span className={styles.formula}>air per cylinder = VE × V<sub>cyl</sub> × ρ</span>
        <br /><br />MAP is manifold pressure (about 101 kPa at wide open naturally aspirated, higher with boost, down to about 30-45 kPa at a real idle). R is the gas constant for air, 287 J/(kg·K). T is charge temperature.
        <br /><br />Two consequences worth internalising. <b className={styles.em}>Boost raises MAP</b>, so it directly multiplies air mass. And <b className={styles.em}>compressing air heats it</b>, which lowers density and gives some of that gain back. That is the entire reason intercoolers exist. You can watch both in the datalog's MAP and IAT columns.
      </Article>

      <Article g="ecu" title="8. Step 2: how much fuel does that need?">
        Fuel mass follows directly from air mass and your lambda target:
        <br /><br /><span className={styles.formula}>fuel per cylinder = air per cylinder ÷ (λ × stoich)</span>
        <br /><br />Nothing is fudged here. Because E85's stoichiometric ratio is 9.8 instead of 14.7, the same lambda target automatically demands about 1.5× the fuel mass. It falls straight out of the chemistry, which is why E85 needs a much bigger fuel system for the same power.
      </Article>

      <Article g="ecu" title="9. Step 3: pulse width, and the hard time limit">
        The ECU never commands "fuel". It commands a number of milliseconds. That comes from the required fuel mass and the injector's flow rating, plus dead time (the 0.5 to 1 ms an injector takes to physically open at running voltage, different for every injector) and, on short pulses only, a short pulse adder:
        <br /><br /><span className={styles.formula}>PW = fuel per cylinder ÷ (injector cc/min × fuel density ÷ 60000) + dead time + short pulse adder</span><br />
        <span className={styles.formula}>cycle time = 120000 ÷ RPM&nbsp;&nbsp;(ms per 720° cycle)</span><br />
        <span className={styles.formula}>duty % = PW ÷ cycle time × 100</span>
        <br /><br />A four-stroke injects once every two crank revolutions, so at 7500 RPM there are only 16 ms in a cycle. An injector needing 15 of them is at 94% duty. Past about 90% there is no time left, and the mixture goes lean <i>no matter what your AFR table says</i>. This is a physical wall, not a calibration choice.
        <br /><br /><b className={styles.em}>Critical:</b> the ECU calculates that pulse width for the injector size it has been <i>told</i> is fitted. Fit bigger injectors without updating the injector scaling on TUNE → INJECTORS and every pulse delivers proportionally more fuel than intended, and the engine runs rich everywhere regardless of your tables.
        <br /><br />Size is only the first of three numbers. Dead time is a fixed time, so an error of 0.2 ms is about 1% of a 15 ms pulse and 20% of a 1 ms one: full load looks right while the idle trims sit far off. That pattern is how a tuner tells a wrong dead time from a wrong flow rate, which is off by the same share everywhere. The data sheet of the injectors fitted is on TUNE → INJECTORS.
      </Article>

      <Article g="ecu" title="10. Step 4: open loop, closed loop, and fuel trims">
        At part throttle the ECU runs <b className={styles.em}>closed loop</b>: it reads the oxygen sensor and corrects fuelling in real time. <b className={styles.em}>Short term fuel trim (STFT)</b> is that instant correction; <b className={styles.em}>long term fuel trim (LTFT)</b> is what it has learned and stored over time. Watch both on the engine stand's gauges: fit an intake without rescaling the MAF and you can see STFT swing, then hand off to LTFT as it learns.
        <br /><br />Above roughly 85 kPa this app&apos;s ECU switches to <b className={styles.em}>open loop</b> and stops listening to the O2 sensor, following your tables blind. Cars with a narrowband sensor have to work this way: at wide open throttle you want a rich power mixture, and that sensor only sees either side of stoichiometric. Many newer cars have a wideband from the factory and keep trimming at full throttle, so check which kind you have before you read its trims.
        <br /><br />It is also why <b className={styles.em}>wide open throttle is where a bad tune bites</b>. In open loop, errors that the trims quietly cover at cruise pass straight through at full load.
      </Article>

      <Article g="ecu" title="11. Step 5: from combustion to torque at the wheels">
        Fuel energy becomes indicated work on the piston, then the engine pays its own bills. The work is not estimated. The simulator integrates one cylinder through the closed part of its cycle, two crank degrees at a time:
        <br /><br /><span className={styles.formula}>dQ = Wiebe burn fraction × fuel energy</span><br />
        <span className={styles.formula}>dp = (γ−1)/V × dQ − γ × p/V × dV</span><br />
        <span className={styles.formula}>IMEP = ∮ p dV ÷ V<sub>cyl</sub></span><br />
        <span className={styles.formula}>PMEP = exhaust pressure − intake pressure</span><br />
        <span className={styles.formula}>BMEP = IMEP − friction − PMEP</span><br />
        <span className={styles.formula}>torque = BMEP × Vd ÷ 4π</span>
        <br /><br /><b className={styles.em}>Why integrate instead of multiply?</b> Because spark timing does not scale the work done. It moves <i>when</i> the heat arrives relative to a piston that is somewhere different at every crank angle. Burn too early and rising pressure fights the piston still coming up. Too late and the burn happens into a cylinder already expanding. MBT is where those two losses balance, and it falls out of the integration rather than being looked up.
        <br /><br />Raising compression makes power the honest way here: a smaller clearance volume means a longer expansion, and the integral simply comes out bigger.
        <br /><br /><b className={styles.em}>Pumping loss</b> is the one people forget: at part throttle the engine is working hard to breathe against a closed throttle, and that shows up as wasted work. Under boost it flips: if the turbine is not choking the exhaust harder than the compressor is filling the intake, the gas-exchange loop can actually hand work back.
      </Article>

      <div className={styles.part}>Part 3: The tuning process</div>
      <div className={styles.partGoal}>After this part you can run the tuning loop, read a datalog, and tell a calibration fault from a hardware limit.</div>

      <Article g="how" title="12. The loop: change → pull → read → adjust">
        This is the whole method, and it is not a simplification:
        <br /><br /><b className={styles.em}>1. Change one thing.</b> One table region, one hardware item. Change three and you will not know which one mattered.
        <br /><br /><b className={styles.em}>2. Run a pull.</b> Nothing is known until it is measured. There is no preview in this app on purpose.
        <br /><br /><b className={styles.em}>3. Read the log first.</b> Before looking at the power number, read the Pull Log and check the datalog for gaps between commanded and actual. Power that came with 6° of knock retard is not power you keep.
        <br /><br /><b className={styles.em}>4. Adjust and repeat.</b> The next pull draws the previous one dashed behind it (labelled Prev), so you can see whether the change helped, and where. Pin a pull on DYNO › HISTORY to compare against it instead. Small logged steps beat big guesses, every time.
        <br /><br /><TryIt href="#/dyno/result">DYNO</TryIt>
      </Article>

      <Article g="ecu" title="13. A worked example: first turbo tune">
        Fit a turbo on BUILD → INDUCTION, set its Boost target curve on TUNE → BOOST to about 8 psi, and run a pull without touching the tables. Do this here and never on a real car: there, the spark comes out and the fuel goes in before the first pull. It will score terribly, and here is why: a factory naturally-aspirated calibration has no real tuning above 101 kPa, so the boost rows are just a copy of the wide-open-throttle row, with far too much timing for the cylinder pressure you have just created, and leaner (12.4–12.9:1) than boost wants.
        <br /><br /><b className={styles.em}>Read the log.</b> It will report knock across most of the range, with the RPM band and how many degrees the ECU pulled.
        <br /><br /><b className={styles.em}>First, the air meter.</b> The turbo&apos;s pipework changes how the air flows past the MAF, so it reads about 8% low, and every fuel sum built on it is short. The log&apos;s first entry says so and gives the MAF scalar to set on TUNE → SENSORS.
        <br /><br /><b className={styles.em}>Then the fuel, before the timing.</b> Tuners work fuel before timing, because the knock limit and best-torque timing both move with the mixture. On FUEL, richen the rows above 100 kPa toward lambda 0.83 (about 12.2:1 on gasoline). The cooling the extra fuel brings is what boost needs. The pull log lists its entries in this same order: setup, fuel, spark, boost.
        <br /><br /><b className={styles.em}>Then the timing.</b> On SPARK, pull the rows above 100 kPa down. The richer mixture bought a few tenths of a degree, not the whole fix. A common rule of thumb is 1–1.5° per psi of boost (about 3–4.5° per 20 kPa), and this app's stock V6 wants the top of that or a little more: at 3500 RPM its knock limit falls from about 26° at 100 kPa to about 17° at 133 kPa (5 psi) with no intercooler, and about 19° with one. An intercooler is worth fitting first. Pull again.
        <br /><br /><b className={styles.em}>Then check the fuel system.</b> If the log reports injectors maxed, that is hardware: fit bigger injectors and set the matching injector scaling on TUNE → INJECTORS, or ask for less boost. Nothing in the tables can create fuel that the injectors have no time to deliver.
      </Article>

      <Article g="ecu" title="14. How to read the datalog columns">
        The datalog is where diagnosis actually happens. Read it in pairs:
        <br /><br /><b className={styles.em}>Timing: asked → got.</b> If they differ, the ECU overrode you. That is knock retard, and the gap is roughly how far past the limit your table was (the ECU retards in whole steps, so it can pull a little more than the overshoot).
        <br /><br /><b className={styles.em}>Mixture: asked → got.</b> If actual is not what you commanded, the cause is upstream of the fuel table: usually MAF scaling or injectors out of duty. Do not "fix" it by editing fuel cells; fix the cause.
        <br /><br /><b className={styles.em}>Airflow.</b> An engine near 300 hp flows around 210–230 g/s at peak power, about what a real one needs (article 34), which is a quick sanity check on whether your VE table is plausible.
        <br /><br /><b className={styles.em}>Injectors.</b> Duty above 90% is the wall. <b className={styles.em}>Heat.</b> Sustained EGT above about 950–1000°C cooks turbines and valves; it rises with retarded timing and as the mixture leans toward stoichiometric, and a rich mixture is what pulls it back down: going from 13.5 to 11:1 cools it by about 60 °C here, and by at least that much on a real engine.
        <br /><br /><TryIt href="#/dyno/data">DYNO › DATA</TryIt>
      </Article>

      <Article g="ecu" title="15. What tuning can fix, and what it can't">
        <b className={styles.em}>Calibration faults, which tables fix completely:</b> knock (pull timing), a full-throttle target too lean or too rich for the engine (FUEL table), cells that miss their target (VE table), MAF drift after an intake change (MAF scalar), injector mismatch (set the ECU injector size). Fix the cause and the score recovers.
        <br /><br /><b className={styles.em}>Physical limits, which no table touches:</b> injectors out of duty cycle, valve float, a compressor past its efficient range, a cam that has moved the powerband somewhere you did not want. The Pull Log always names both routes when you hit one: change the hardware, or ask less of it.
        <br /><br />Knowing which kind of problem you are looking at is most of what separates a tuner from someone guessing at numbers.
      </Article>

      <Article g="ecu" title="16. Habits that keep engines alive">
        Target zero knock, not "acceptable" knock. Stay on the rich side of best power until you have confirmed margin. Never chase a number you have not measured. When something looks wrong, find the cause rather than compensating for it downstream. A MAF error corrected by bending the AFR table will be wrong again the moment load changes.
        <br /><br />And watch engine health in the status strip. Damage here builds up over several pulls, so you have time to see it and learn. A real engine gives no such promise: one lean or knocking pull on boost can break a piston.
      </Article>

      <div className={styles.part}>Part 4: What the simulator is doing</div>
      <div className={styles.partGoal}>After this part you can say where the model&apos;s numbers come from, what the rest of the ECU does, and where the simulator simplifies.</div>

      <Article g="engine" title="17. The turbo is a machine, not a boost knob">
        A compressor is not a pump that delivers whatever number you type. It is a wheel with a <b className={styles.em}>map</b>: for a given pressure ratio it can only pass so much air, and it is only efficient in the middle of that map.
        <br /><br />Off the left edge is <b className={styles.em}>surge</b>: too little flow for the pressure being asked, and the air stalls off the blades and reverses. Off the right edge is <b className={styles.em}>choke</b>, and this one is a hard wall rather than a penalty. Once the inducer reaches the speed of sound, no more air goes through it at any shaft speed. Asking for more boost past that point adds nothing here; on a real car it also overspeeds the turbo and heats the air.
        <br /><br />What actually sets boost is an <b className={styles.em}>energy balance</b>. The turbine takes power out of the exhaust; the compressor spends it on the intake. Boost is wherever those two settle. That is why exhaust temperature and turbine size change boost without you touching the target, and why a wastegate lowers backpressure the moment it cracks open.
        <br /><br />Boost builds from nothing as the turbo spools, and it stops at the first pressure the turbine cannot hold. At low RPM in this app that is often the surge line: past it the compressor cannot hold the pressure at so little flow. On a real car it is more often the turbine, which has too little exhaust to drive it yet. Either way, asking for 15 psi at 2000 RPM gets you what the turbo can make there, never less than asking for 5 would.
        <br /><br />So when the app refuses you boost, that is not a rule. It is the hardware. Change the turbine, the compressor, or how much exhaust energy you are making.
        <br /><br /><b className={styles.em}>Big engines run out of compressor.</b> A 7-litre V8 at 7500 RPM and 10 psi asks for roughly 80 lb/min of air; one Large compressor here chokes near 66. The boost falls away before redline however high you set the target, and the small turbine that came with it dams the exhaust on the way out. That is why big engines so often run <b className={styles.em}>twin turbos</b>: two in parallel, each with its own compressor and turbine, pass twice the air at the same boost. BUILD › Induction has a Single/Twin picker, with a line comparing what your engine needs at the rev limit to where the fitted compressors choke.
      </Article>

      <Article g="engine" title="18. What boost costs: pumping work and backpressure">
        Boost is usually taught as free power. It is not, and the bill arrives in two places.
        <br /><br />First, <b className={styles.em}>pumping work</b>. Every cycle the engine has to push the exhaust out against whatever pressure is in the manifold and draw the next charge in. The cost is the difference between exhaust pressure and intake pressure. With a small or nearly choked turbine, exhaust manifold pressure can run well above boost pressure. The engine is pushing out harder than it is being fed, which is a straight torque loss before the crank sees anything.
        <br /><br />Second, <b className={styles.em}>residuals</b>. High exhaust pressure relative to intake pressure means more burned gas stays behind, or backflows during overlap. That hot, inert leftover does two things: it slows the flame (so MBT moves, see article 4) and it raises the starting temperature of the next charge, which feeds straight into the knock clock from article 5.
        <br /><br />This is the real reason turbine sizing matters, and why two setups making identical boost can be nothing alike to drive.
      </Article>

      <Article g="engine" title="19. Where the heat actually goes">
        Burning fuel does not hand all its energy to the piston. A large share goes through the chamber walls to the coolant, and the rate depends on how fast the gas is moving and how hot it is, not on a fixed percentage.
        <br /><br />This app uses the standard correlation for that (Woschni), against a wall at roughly 450 K and an area that grows as the piston uncovers the bore. Heat loss is therefore worst where gas velocity and temperature are highest: right around peak pressure.
        <br /><br />The other thing most simple models get wrong is that burned and unburned gas are not the same substance. Hot burned products have a lower ratio of specific heats than cool unburned charge. Treating the whole cylinder as unburned air overstates peak pressure by about 7% in this app's engine at full throttle. This app carries <b className={styles.em}>two zones</b> and blends between them by how much has burned so far, with dissociation (high-temperature products holding energy back) worked out from its chemical equilibrium at every step and handed back to the gas as it cools.
        <br /><br />That is why the exhaust gas temperature in the datalog responds to timing the way it does: retard leaves more heat release happening late, and the gas leaves before it has given it up.
      </Article>

      <Article g="how" title="20. Why the textbook Otto cycle is not your engine">
        Physics classes teach the <b className={styles.em}>air-standard Otto cycle</b>, whose efficiency is a famously tidy formula depending on compression ratio alone. Interactive versions are worth playing with (see article 22) because they build the right intuition about compression and about why heat must be thrown away.
        <br /><br />But NASA's own primer states the assumptions plainly: no heat crossing the walls, no friction, and "instantaneous burning occurring at constant volume". Your engine does none of those. Combustion takes 40 to 60 crank degrees, heat leaves through the walls the whole time (article 19), the working fluid changes composition as it burns, the cylinder never empties cleanly (article 18), and spark timing has consequences (article 5).
        <br /><br />Every one of those is a place a real engine loses efficiency, and every one is a place a <b className={styles.em}>tuner has leverage</b>. If the ideal cycle were accurate there would be nothing to tune but compression ratio.
        <br /><br />NASA adds that real losses "are normally accounted for by efficiency factors which multiply and modify the ideal result". That multiply-by-a-factor approach is exactly what this app used to do and no longer does: it integrates pressure through the cycle and takes the work out. The fitted realization factor was deleted once the cycle was solved properly.
      </Article>

      <Article g="sources" title="21. Where the engine model comes from">
        The engine model is built on published correlations. They do not cover everything: some constants are fitted, and the notes beside them in the source say so.
        <br /><br /><b className={styles.em}>Combustion.</b> Wiebe (Vibe) function for mass-burned fraction. Heywood, <i>Internal Combustion Engine Fundamentals</i> (McGraw-Hill, 2nd ed. 2018) for the two-zone treatment and the 8–10° ATDC MFB50 optimum in article 4.
        <br /><br /><b className={styles.em}>Knock.</b> Douaud &amp; Eyzat, "Four-Octane-Number Method for Predicting the Anti-Knock Behavior of Fuels and Engines", SAE 780080 (1978): the ignition-delay correlation. Livengood &amp; Wu, 5th Symposium on Combustion (1955): the integral that accumulates it. Together these are article 5. The delay is multiplied by one fitted number, 2.5, set so that GM&apos;s own stock spark tables sit at or under the knock limit; the published formula on its own says those engines knock on their factory tune.
        <br /><br /><b className={styles.em}>Heat transfer.</b> Woschni, SAE 670931 (1967). Article 19.
        <br /><br /><b className={styles.em}>Control and gas exchange.</b> Guzzella &amp; Onder, <i>Introduction to Modeling and Control of Internal Combustion Engine Systems</i> (Springer, 2nd ed. 2010). Eriksson &amp; Nielsen, <i>Modeling and Control of Engine and Drivetrain Systems</i> (Wiley, 2014). Blair, <i>Design and Simulation of Four-Stroke Engines</i> (SAE, 1999).
      </Article>

      <Article g="sources" title="22. Further reading, if you want the fundamentals first">
        This app starts partway up. If the ideal cycle or the chemistry is new to you, these are better first stops.
        <br /><br /><b className={styles.em}>The ideal cycle.</b> NASA Glenn's Beginner's Guide sets out the Otto cycle and names its assumptions. PhysSandbox has interactive P–V comparisons of the Otto, Diesel, Carnot and Stirling cycles. New3JCN publishes 350+ browser physics simulations under CC BY 4.0, including gas laws and P–V diagrams.
        <br /><br /><b className={styles.em}>Combustion chemistry.</b> Argonne National Laboratory's combustion programme, for how detailed reaction kinetics and fuel autoignition are actually modelled. It is the research-grade version of what article 5 approximates.
        <br /><br /><b className={styles.em}>Engines and emissions generally.</b> The US Department of Energy's internal combustion engine overview, and the Royal Society of Chemistry's material on the chemistry of car engines, for combustion products and aftertreatment, the subject article 23 explains this app leaves out.
      </Article>

      <Article g="how" title="23. What this model does not do">
        Three limits matter most. Article 34 has the measured ones.
        <br /><br /><b className={styles.em}>Autoignition is a correlation, not chemistry.</b> Article 5's survival time comes from a published empirical fit. That is the standard engineering approach, and good across normal running. But real autoignition is a branching chain reaction through hundreds of intermediate species, and it does something the fit cannot: over one band of temperature gasoline gets <i>harder</i> to ignite as it gets hotter, and can light in two stages. Laboratories model this with detailed kinetic mechanisms and large computers. A browser cannot.
        <br /><br /><b className={styles.em}>There is no emissions chemistry.</b> Nothing here computes NOx or unburned hydrocarbons, and carbon monoxide is worked out only for the heat it carries away. So the app can say what lambda does to power and to knock, but never what it does to what leaves the pipe. Worth knowing: the narrow band around lambda 1.00 exists mainly because a three-way catalyst only converts all three pollutants at once inside it. Closed loop is an emissions strategy first.
        <br /><br /><b className={styles.em}>Fuel is a few properties, not a mixture.</b> Pump gasoline blends hundreds of hydrocarbons. Here each fuel carries a stoichiometric ratio, density, heating value, latent heat and antiknock index. That is enough for a tuner's decisions, not enough to say anything about distillation or seasonal blending.
      </Article>

      <Article g="engine" title="24. Why the engine sounds the way it does">
        The sound here is not a recording. It is built live from what the engine is doing, so the things you change are the things you hear.
        <br /><br /><b className={styles.em}>An exhaust note is a train of pulses.</b> Every time a cylinder's exhaust valve opens, the gas still inside it at several bar rushes out (the blowdown), and then the piston pushes out what is left. A pipe radiates the <i>rate of change</i> of the flow leaving it, so each event is heard as a sharp edge as the valve cracks, a rush of turbulence while the gas leaves near the speed of sound, and a softer swell as the piston pushes. How often they come is set by engine speed and cylinder count:
        <br /><span className={styles.formula}>firing Hz = RPM ÷ 60 × cylinders ÷ 2</span>
        <br /><b className={styles.em}>Where the pulses fall is the layout.</b> Each pulse is placed at the crank angle that cylinder actually fires at. A cross-plane V8's banks are offset, so at 3000 RPM its pulses arrive 3.6, 5.0 and 6.4 ms apart instead of an even 5.0, and that unevenness <i>is</i> the rumble. Even-fire the same engine and it stops sounding like a V8. A 60/120° V6 fires evenly and rings hard and hornlike. A four fires twice a revolution, far enough apart to hear separately, which is the hollow four-cylinder sound.
        <br /><br /><b className={styles.em}>Every pulse is computed, not drawn.</b> For each event the app works out the flow through the valve step by step: the cylinder starts at the pressure the burn left it at, the valve opens along the cam's flank, the gas leaves choked and then subsonic, and the piston moves as the crank turns. So the tune is in the sound: more timing, boost or load leaves more pressure at valve opening and a harder bark; a closed throttle leaves the cylinder below the pipe, so gas rushes back in first and the note goes soft. The valve opens over fixed crank degrees, so at idle an event takes about 13 ms and thuds, and at 6000 RPM it takes under 2 and cracks.
        <br /><br /><b className={styles.em}>No two cycles are the same.</b> A real engine never repeats itself, and a repeated cycle is the fastest way to make one sound synthetic. One cycle resembles the next only loosely: the app uses a correlation of about a half between one cycle and the next, a figure for a diluted, lopey idle. So three things vary here, as they do in the metal: combustion scatters from cycle to cycle (the pressure late in the stroke varies by roughly 5% at full throttle and more at light load), each cylinder breathes a few percent differently from its neighbours, and a strong cycle speeds the crank so the next event arrives a touch early. That last one is an idle effect: the flywheel's energy grows with the square of engine speed, so at 4000 RPM the same cycle barely moves it and a fast engine keeps near-even time. On a fuel cut (the overrun and the limiter) nothing is burning, so there is nothing to scatter: the cylinders pump the same charge out every cycle. Every event is computed at every speed, and nothing is looped.
        <br /><br /><b className={styles.em}>The pipes turn pulses into a note.</b> On its way out, each pulse runs through the primaries, the collector, the converter, the muffler and the tailpipe. Every one of those is a tube, and a pressure wave runs down a tube at the local speed of sound. Wherever the pipe changes size, part of the wave bounces back and part carries on. It bounces back upside down where the pipe widens, which is exactly what a collector and a muffler's chambers are for. The walls, the converter's honeycomb and the muffler's packing soak up energy, the treble fastest. At the open end the bass reflects back up the pipe and the treble escapes. So the system rings at many frequencies at once, each fading at its own rate:
        <br /><span className={styles.formula}>a tube open at both ends: f = c / 2L &nbsp;·&nbsp; closed at one: f = c / 4L</span>
        <br />The app computes that response from your build (every length, area and gas temperature) and plays every pulse through it. The exhaust is worked out from your parts, not taken from a recording. A bigger engine with a bigger pipe is a longer, larger system, so it rings lower. Hot gas carries sound faster, so the whole system tunes up as the engine warms and comes on song. A straight-through cat-back swaps a reactive muffler for a perforated tube, so more treble gets out. A turbine takes work out of every pulse and smears what is left, which is why a turbo engine sounds muted.
        <br /><br /><b className={styles.em}>Why full throttle barks and idle thuds.</b> A small pressure wave travels at the speed of sound. A big one does not: the gas in its crest is moving fast, so the crest travels faster than the base and catches up with the front. A full-load pulse sharpens as it runs down the primary, and a sharper front carries more high harmonics. That is the bark, the crack, the rasp. Most of it happens in the primary: the collector is several times wider, so the same gas moves through it far slower and sharpens it far less. At idle the pulses are too small to steepen, so they arrive as soft thuds. The app runs every pulse down its primary and collector this way, so the same engine sounds different at idle, cruising and flat out, as a real one does.
        <br /><br /><b className={styles.em}>Why a revving engine sings instead of ringing.</b> At idle the gas in the pipes barely moves (about 1% of the speed of sound), so the pipes ring freely between pulses, and that ringing is the deep burble of an idle. Flat out, the gas runs down the tailpipe at about a fifth of the speed of sound. Turbulent flow along the walls takes energy out of every wave, and gas rushing past the muffler's perforated core makes its packing absorb far more, so the pipes stop ringing. What is left is carried by the pulses themselves: a note that climbs with the revs, led by the firing frequency. The app works out how fast the gas is moving from the flow of every pulse and damps the pipes to match, so a blip of the throttle opens the note up and a lift lets the pipes ring again.
        <br /><br /><b className={styles.em}>Each cylinder has its own pipe.</b> A cast manifold is a log: the end cylinder runs the length of it, the one by the outlet barely any. Those few milliseconds of difference stagger the pulses, which is why a stock engine sounds lumpier than the same engine on headers. Tuned headers are built to equal lengths, so the pulses arrive on their firing intervals. A V's two banks each have their own system, and one is always a little longer than the other.
        <br /><br /><b className={styles.em}>Starting it.</b> A starter motor turns the engine through a small gear on the flywheel's ring gear (about 135 teeth), so it whines at the crank's revolutions per second times that. Every cylinder coming up on compression slows the crank and every one going over the top lets it run, so the crank surges several times a revolution and the whine rises and falls with it. That is the "rur-rur-rur" of an engine turning over: faster for more cylinders, harder for more compression. When it catches, the starter lets go and spins down.
        <br /><br /><b className={styles.em}>What each change does:</b>
        <br /><b className={styles.em}>Cylinder count</b>: pulse rate and spacing pattern. The biggest single factor.
        <br /><b className={styles.em}>Displacement and bore</b>: a bigger cylinder has more gas to push out and a bigger valve to push it through, so each event is bigger, and it goes into a longer system, so the note sits lower and deeper.
        <br /><b className={styles.em}>Cam duration</b>: overlap dilutes the charge at idle, so combustion scatters far more from cycle to cycle and some cycles barely burn. The note surges and stumbles. That is lope.
        <br /><b className={styles.em}>Exhaust</b>: a bigger pipe restricts less and rings lower; a cat-back lets more treble out; headers line the cylinders' pulses up and smooth the note.
        <br /><b className={styles.em}>Intake</b>: induction noise rising with airflow.
        <br /><b className={styles.em}>Turbo</b>: the whistle is the compressor's blade-pass tone tracking shaft speed; the rush is air actually being moved. On a small engine that induction noise dominates, which is why a turbo four whooshes rather than barks.
        <br /><b className={styles.em}>Ignition timing</b>: retarded means the burn is still going as the valve opens, dumping energy down the pipe: a harder, raspier note, and a hotter exhaust.
        <br /><b className={styles.em}>Mixture</b>: rich burns slower and softer; lean is sharp and thin.
        <br /><b className={styles.em}>Compression</b>: a smaller clearance volume changes how the cylinder empties, and a faster pressure rise gives a harder crack on each pulse.
        <br /><b className={styles.em}>Knock</b>: a rattly edge, because that is literally what knock is: a shockwave ringing the cylinder.
        <br /><b className={styles.em}>Throttle</b>: more charge, more pressure at valve opening, and every pulse hits harder. A fuel cut on the limiter or the overrun makes every pulse weaker without going silent, because the cylinders are still pumping air: on the limiter the throttle is still open and the engine stays loud, and on the overrun it falls away towards idle.
        <br /><br />This matters beyond the game. Tuners diagnose by ear constantly: a lumpy idle, a lean rasp, a knock rattle. The sound is data.
      </Article>

      <Article g="sources" title="25. Further reading on engine sound">
        The ideas above are standard acoustics. These explain them properly.
        <br /><br /><b className={styles.em}>Burns Stainless, "Exhaust Header Theory".</b> How pressure waves travel through a header and reflect at an open end as a negative pressure wave, which is what header tuning uses to scavenge the cylinder. Also why collector design changes the wave that comes back.
        <br /><br /><b className={styles.em}>Flatirons, "Resonance and Reverberation".</b> The plain-language version: resonance when tube length matches the wavelength, interference setting tone, and larger diameter giving a louder, more open note.
        <br /><br /><b className={styles.em}>HowStuffWorks, "How Mufflers Work".</b> Why a muffler is not simply a restriction: chambers tuned to cancel particular frequencies, and packing that absorbs broadband energy.
        <br /><br /><b className={styles.em}>Car and Driver, "Why Various Engine Types Sound So Different".</b> Firing intervals and crank arrangement as the origin of layout character, the cross-plane V8 rumble in particular.
        <br /><br /><b className={styles.em}>PhET, "Sound Waves"</b> (University of Colorado Boulder), and <b className={styles.em}>Britannica, "Sound (physics)"</b>. The fundamentals underneath all of it: pressure waves, wavelength and frequency, interference, standing waves and resonance. Start here if the rest assumed too much.
        <br /><br /><b className={styles.em}>ScienceDirect, engine noise and vibration.</b> Reference material on exhaust system acoustics, for the level above this app.
      </Article>

      <Article g="ecu" title="26. The rest of the ECU, and why you can mostly leave it alone">
        <b className={styles.em}>In short:</b> your three tables are the tune. Everything else on TUNE starts at a working factory setting and only needs you when a log points to it.
        <br /><br />A real ECU reads a base value from each of your tables (air, spark, mixture) and then adjusts it for conditions: engine temperature, intake air temperature, altitude, ethanol, each cylinder. On top of that it runs controllers for boost, cams, idle and knock, and protections that step in when something goes wrong.
        <br /><br />None of these adds power by itself. A correction only changes what the ECU <i>asks for</i>; the engine answers with the same physics as always. Twenty degrees of advance from a correction is worth exactly what twenty degrees in your SPARK table would be.
        <br /><br />Each page on TUNE opens with a short guide: what it is for, when to come to it, and whether anything on it has been changed. An amber dot marks any setting that is not factory, and <b className={styles.em}>Factory</b> puts a page back.
        <br /><br /><b className={styles.em}>What to do:</b> tune the three tables first. When a number in the log looks wrong, look at WHERE THE NUMBERS COME FROM on the engine stand, which appears while the engine is running (or the engine-management block in the dyno datalog). It lists every adjustment in order, so you can see which one moved it.
      </Article>

      <Article g="ecu" title="27. Sensors: the ECU only knows what it measures">
        <b className={styles.em}>In short:</b> the ECU sees voltages, not the truth. If its setting for a sensor does not match the sensor fitted, it acts confidently on a wrong number.
        <br /><br />Every sensor sends a voltage. The ECU turns it back into pressure, mixture or temperature using the setting it was given for that part. The part is chosen on BUILD; the setting is on TUNE › SENSORS.
        <br /><br /><b className={styles.em}>MAP sensor.</b> A 1-bar sensor reads up to atmospheric and stops. On a turbo engine the ECU never sees boost, so it fuels and times every boosted point as if it were at 100 kPa. The engine runs lean and over-advanced exactly where it can least afford it.
        <br /><br /><b className={styles.em}>Wideband.</b> Controllers use different voltage scales. Read one with another&apos;s scale and closed loop steers the <i>reading</i> onto target while the real mixture is somewhere else.
        <br /><br /><b className={styles.em}>Temperature sensors.</b> Different makers&apos; sensors disagree by tens of degrees at the same voltage, so the wrong setting means the wrong warm-up fuel and the wrong idle.
        <br /><br /><b className={styles.em}>What to do:</b> whenever you change a sensor on BUILD, look at the note under it. If it says the ECU does not match, press <b className={styles.em}>Set ECU to match</b>. TUNE › SENSORS lists any mismatch too. To see what a broken sensor does, inject a fault on the engine stand.
      </Article>

      <Article g="ecu" title="28. Fuel over time: pressure, injector delay and the port wall">
        <b className={styles.em}>In short:</b> the ECU does not squirt a weight of fuel; it holds an injector open for a time. Pressure, voltage and a film of fuel on the port walls all change what actually arrives.
        <br /><br /><b className={styles.em}>Fuel pressure.</b> An injector flows as the square root of the pressure across it. A return-style regulator keeps that pressure constant. A fixed-pressure returnless system does not: at 20 psi of boost a 43 psi rail has only 23 psi left across the injector, so it flows about 27% less, unless the ECU corrects for it (TUNE › INJECTORS). A pump that cannot keep up lets pressure sag and leans every cylinder at once.
        <br /><br /><b className={styles.em}>Injector delay.</b> An injector takes about a millisecond to open, longer on low battery voltage. The ECU adds that delay to every pulse from its dead-time table. A wrong table throws off every short pulse, so idle suffers most.
        <br /><br /><b className={styles.em}>The port wall.</b> Some fuel lands on the intake port wall and evaporates off it a moment later. When you hold the throttle steady it balances out. Stab the throttle and the wall soaks up fuel, so the engine goes lean for a moment; lift off and the wall gives it back, so it goes rich. Acceleration enrichment is there to cover exactly that, and a cold wall holds much more.
        <br /><br /><b className={styles.em}>Base fuel schedule (BFS).</b> The pulse the ECU would need for λ 1 on the air it believes. Nissan ECUs log load this way, and it is in the log here too. It is why new injectors are a scaling change first (the injector scaling on TUNE › INJECTORS), and a table change only after.
        <br /><br /><b className={styles.em}>What to do:</b> after fitting injectors, set the injector scaling on TUNE › INJECTORS to match. On a returnless turbo build, set pressure compensation to &ldquo;Fixed rail&rdquo;. If the engine stand&apos;s log goes lean for a moment on a throttle stab, add acceleration enrichment.
      </Article>

      <Article g="ecu" title="29. Knock control listens; it does not know">
        <b className={styles.em}>In short:</b> knock control is a microphone with a volume threshold. Set the threshold wrong and it either pulls timing for noise, or misses real knock.
        <br /><br />The knock sensor is a microphone bolted to the block. It hears knock, but it also hears the valves closing, louder at high RPM and with stiff springs. The ECU calls anything louder than its threshold &ldquo;knock&rdquo;.
        <br /><br /><b className={styles.em}>Threshold too low:</b> valve noise counts as knock, so the ECU pulls timing from an engine that is fine, and power goes flat at the top end. This often appears after a cam or spring change.
        <br /><br /><b className={styles.em}>Threshold too high:</b> real knock goes unheard and keeps going for the whole pull. The log calls this unheard knock, and it wears the engine faster than knock the ECU caught.
        <br /><br />After heavy knock, some ECUs (Nissan&apos;s, for one) switch to a safer timing map and stay there until the engine has been quiet for a while.
        <br /><br /><b className={styles.em}>Why the log shows less timing than you typed (GM V8s):</b> GM&apos;s computers of the LS1 years hold two spark tables, a high-octane one and a low-octane one, and run a blend of the two. Knock moves the blend toward the low-octane table, and quiet running brings it slowly back. The ECU remembers where it got to, so one bad pull can cost timing in the next few, even after you fix the cause. New tuners often answer by typing in more timing. That is the trap: once the ECU has recovered, it runs all of it. Fix the knock, reset the learned value, then pull again. To try it, load a GM engine and turn on Low-octane table on TUNE, SPARK.
        <br /><br /><b className={styles.em}>What to do:</b> never rely on knock control to make a tune safe. Take timing out until the log shows no knock. If the log shows retard at high RPM but no real knock, raise the threshold there.
      </Article>

      <Article g="ecu" title="30. Controllers: boost, idle and cams">
        <b className={styles.em}>In short:</b> each controller compares what it wants with what it measures and nudges an actuator. Push too hard and it overshoots; too gently and it never gets there.
        <br /><br /><b className={styles.em}>Boost.</b> The ECU never sets boost directly. It sets how hard the wastegate is held shut, and the turbo makes what it can under that. In closed loop the ECU corrects the wastegate until boost matches the target. The integral part builds up while the turbo spools and can overshoot when boost arrives; overboost protection catches that. A spring-type wastegate cannot hold less than its spring, whatever the ECU asks.
        <br /><br /><b className={styles.em}>Idle.</b> With your foot off, the ECU holds the engine up on its own: air for slow drift, spark for quick dips, and a kick of extra air the moment the A/C or lights come on. The intake takes about a fifth of a second to respond at idle, so an over-eager controller chases its own delay and hunts.
        <br /><br /><b className={styles.em}>Cams.</b> A phaser turns a whole camshaft. Advancing the intake closes its valve earlier: more low-RPM torque, less at the top. The AIRFLOW table does not know the cam moved, so a phased engine needs the VE-by-cam-angle correction (AIRFLOW page) to keep the mixture right.
        <br /><br /><b className={styles.em}>What to do:</b> change one controller setting at a time and watch it on the engine stand&apos;s log. Put boost next to its target, or RPM next to the idle target, and look for overshoot.
      </Article>

      <Article g="ecu" title="46. VVEL: when the valves do the throttle's work">
        <b className={styles.em}>In short:</b> Nissan&apos;s VQ37VHR (370Z, G37) can change how far its intake valves open while it runs. At light load it uses small lift, so the throttle can sit further open and the engine wastes less work sucking against it.
        <br /><br /><b className={styles.em}>What it is.</b> An ordinary engine makes less power by closing a throttle plate, and the pistons then pull against the vacuum behind it. That is pumping loss. VVEL has an electric motor that turns a control shaft and changes the valve&apos;s stroke, from under 1 mm to about 12 mm. A short stroke also shuts the valve earlier, so the cylinder takes a small breath from a fuller manifold. The throttle plate is still there and does the rest of the work: Nissan&apos;s own table keeps a fair amount of lift at light load.
        <br /><br /><b className={styles.em}>How the ECU runs it.</b> Your pedal asks for air. The VVEL table answers with a valve setting for that speed and load, the intake cam table with an angle, and the throttle plate opens as far as it still has to. Manifold pressure no longer tells the ECU how much air went in, so every table on this engine is read by <b className={styles.em}>load</b>: the air taken against the most it can take at that speed.
        <br /><br /><b className={styles.em}>What a tuner changes.</b> The full-load rows of the VVEL and Intake cam tables, together, a few degrees at a time, on a dyno. More lift helps at high speed; too much at low speed lets the valve shut so late that air goes back out. After every change the VE table is out of date, so correct it from a log.
        <br /><br /><b className={styles.em}>What to leave alone.</b> The largest-duration limit: on the car it keeps the valves off the pistons. The full-load air curve, unless the engine really breathes differently. And do not chase a VVEL fault with fuel or spark: when the motor or its sensor fails, the car holds small lift and cuts fuel above 3,500 RPM until it is repaired.
        <br /><br /><b className={styles.em}>Try it:</b> pick the VQ37VHR on BUILD, start it on the engine stand and add the VVEL and Throttle blade channels to the log. Press the pedal slowly and watch which moves first. Then switch on the VVEL fault and read the code.
        <br /><br /><b className={styles.em}>What the app leaves out.</b> It counts the saved pumping work, about 3% less fuel at a cruise. Nissan reports 10% for the whole system, which also turns more easily at small lift.
      </Article>

      <Article g="ecu" title="47. Cylinder deactivation: a V8 on four">
        <b className={styles.em}>In short:</b> the Audi 4.0 TFSI can stop using four of its eight cylinders at light load. The other four do the whole job and the engine burns less fuel. You keep the same torque.
        <br /><br /><b className={styles.em}>Why it saves.</b> A big engine at a cruise is mostly throttled: the pistons pull against the vacuum behind the plate, and that work is lost. Shut four cylinders and the four that are left have to work about twice as hard, so the manifold runs nearer outside pressure and there is less vacuum to pull against. They also lose less heat for each bit of work. Friction does not go away: all eight pistons still move.
        <br /><br /><b className={styles.em}>What happens in a shut cylinder.</b> The cams slide to a lobe with no lift, so both valves stay closed, and the injector and spark plug stop. The gas trapped inside is squeezed and lets go again, like a spring. It gives back most of what it takes.
        <br /><br /><b className={styles.em}>How the ECU runs it.</b> It waits for steady driving inside the limits on TUNE → VVT: speed, coolant, gear and torque. Then it raises the manifold pressure, shuts cylinders 2, 3, 5 and 8 one after the other, and holds the spark back for a moment so you do not feel the extra air. Ask for more torque than four can give and all eight come back in about a third of a second. A full-throttle pull always runs all eight.
        <br /><br /><b className={styles.em}>What a tuner changes.</b> Mostly nothing, or off. Raising the torque line past where four cylinders stay in closed loop costs fuel instead of saving it. The VE, spark and AFR tables are read at the higher manifold pressure while four run, so a mistake in the middle rows shows up at a cruise.
        <br /><br /><b className={styles.em}>Try it:</b> pick the Audi 4.0 TFSI on BUILD, start it on the engine stand and add the Cylinders firing channel to the log. Hold a light, steady pedal for a few seconds, watch the count and the manifold pressure, and listen to the exhaust. Then switch on the fault and read the code.
      </Article>

      <Article g="ecu" title="48. Two turbos that take turns, and six throttles">
        <b className={styles.em}>In short:</b> the Supra&apos;s 2JZ-GTE uses one small turbo at low speed and two at high speed. The Skyline&apos;s RB26DETT runs both of its turbos all the time and has a throttle for each cylinder.
        <br /><br /><b className={styles.em}>Why take turns.</b> A turbo needs exhaust to spin it. At low speed there is not much, and sharing it between two turbos makes both slow. So below about 4,000 RPM valves shut the second turbo off, and all six cylinders blow through the first. Half the spinning weight gets all the exhaust, and boost builds about twice as fast.
        <br /><br /><b className={styles.em}>Why not stay on one.</b> One small turbine is a small hole. As the revs rise, exhaust backs up behind it and pushes against the pistons, and soon it cannot hold boost at all. Bring in the second turbo and the back-pressure drops at once, so torque steps up.
        <br /><br /><b className={styles.em}>The change.</b> From about 3,500 RPM a small bypass valve lets some exhaust through the second turbo, so its wheel is already turning when it joins. Then the two main valves open.
        <br /><br /><b className={styles.em}>What a tuner changes.</b> TUNE → BOOST has the speed where the second turbo joins. Too late, and the Pull Log says the engine is still on one turbo with boost falling away. Set it to 0 and both run all the time, which owners call true twin: simpler, and slower to build boost. After a change, correct the VE table from a log.
        <br /><br /><b className={styles.em}>Six throttles.</b> The RB26 has six 45 mm plates, one just ahead of each cylinder. Together they open far more area than one throttle, so a light press lets in a lot of air. There is also little space between plate and valve to fill, so the engine answers fast. At full throttle they change almost nothing.
        <br /><br /><b className={styles.em}>Try it:</b> pick the 2JZ-GTE, pull, and look for the torque step at 4,000 RPM. Set the second turbo to join at 5,500 and pull again. Then start it on the engine stand, add the Turbos making boost channel to the log, and rev through the change.
        <br /><br /><b className={styles.em}>What the app leaves out.</b> Toyota&apos;s ECU also looks at the throttle; here only engine speed decides. The short dip in boost at the change is not modelled, so the step you see is cleaner than the car&apos;s. How much the bypass valve flows is an estimate.
      </Article>

      <Article g="ecu" title="31. Protections, limiters, launch and map switching">
        <b className={styles.em}>In short:</b> protections are the ECU saving the engine from a problem. When one trips, fix the problem; do not switch the protection off.
        <br /><br /><b className={styles.em}>Protections</b> watch what the ECU measures: lean mixture under boost, hot exhaust (it adds fuel to cool it), heavy knock, injectors nearly flat out, low oil or fuel pressure, overheating. The Pull Log names any that stepped in.
        <br /><br /><b className={styles.em}>Rev limiters.</b> Fuel cut is smooth and cool. Spark cut sends unburned fuel into a hot exhaust, where it lights; those are the pops, and the extra heat reaches the turbo. A throttle cut just before the limit eases the engine onto it.
        <br /><br /><b className={styles.em}>Launch control</b> holds the engine at a set RPM on the line with the throttle pinned, using spark cut and very late timing. The hot exhaust helps a turbo spool before the car moves.
        <br /><br /><b className={styles.em}>Map switching</b> keeps four whole calibrations in slots (say, pump gas and E85, or street and track) and switches between them, even with the engine running.
        <br /><br /><b className={styles.em}>What to do:</b> keep protections on. If one trips, read what it says, fix the cause, and pull again.
      </Article>

      <Article g="engine" title="32. Horsepower and torque: two views of one number">
        Torque is the twist on the crank. Power is how fast that twist does work: torque times how fast the crank turns. They are not two things an engine makes. They are the same measurement, read two ways:
        <br /><br /><span className={styles.formula}>hp = lb-ft × RPM ÷ 5252</span><br />
        <span className={styles.formula}>kW = N·m × RPM ÷ 9549</span>
        <br /><br />So the two curves always cross at 5252 RPM, and peak power always sits above peak torque: past the torque peak, torque falls more slowly than RPM rises, until it does not. A tune that adds torque at 7000 RPM adds more power than the same torque at 3000.
        <br /><br /><b className={styles.em}>Units.</b> Metric horsepower (PS) is 735.5 W, a little smaller than the 745.7 W imperial horsepower: 1 hp ≈ 1.014 PS. Most of the world quotes kW. None of it changes the engine.
        <br /><br /><b className={styles.em}>Where it is measured.</b> Brake horsepower is measured at the crank, against an engine dyno&apos;s brake. A chassis dyno measures at the wheels, after the gearbox, driveshaft and differential have taken their share. This app reports wheel figures (crank power less a flat 15%), which is why its numbers read lower than a manufacturer&apos;s brochure for the same engine. Compare like with like: a wheel figure against a wheel figure, on the same kind of dyno.
        <br /><br /><b className={styles.em}>Which one you feel.</b> Acceleration comes from wheel torque, and gearing trades RPM for torque. That is why power, not peak torque, decides how fast a car can go: in the right gear, more power is always more torque at the wheel. Torque low down is what makes an engine easy to drive; power is what makes it fast.
      </Article>

      <Article g="sources" title="33. Further reading on engine management">
        <b className={styles.em}>UpRev, &ldquo;Nissan Tuning Guide&rdquo;.</b> How a production ECU is actually calibrated: base fuel schedule and the K-fuel multiplier, the fuel compensation table, cranking enrichment, injector latency as a line against voltage, the fuel target lookup delay, knock listening thresholds and high-detonation maps, cam phasing, throttle-cut rev limits, launch control, flat-foot shifting and map switching.
        <br /><br /><b className={styles.em}>HP Tuners, &ldquo;Switch on the Fly&rdquo; user guide.</b> Map slots on a production ECU: a default slot, a maximum, which tables switch, and the active slot remembered across a restart.
        <br /><br /><b className={styles.em}>HP Tuners, &ldquo;A Beginner&apos;s Guide to Engine Tuning&rdquo;.</b> Horsepower, torque and their units; mixture, timing and exhaust flow as the three things a tune works on; and the split every tuning suite has between an editor that changes the calibration and a scanner that logs what the engine did with it. Here those are TUNE and the dyno datalog.
        <br /><br /><b className={styles.em}>Driven Racing Oil, &ldquo;A Complete Guide to High-Performance Engine Tuning&rdquo;.</b> The whole job at a glance (remap, mixture, timing, forced induction, cams), and the two habits that matter most: change one thing at a time and measure it, and put reliability ahead of the peak number.
        <br /><br /><b className={styles.em}>C. F. Aquino, &ldquo;Transient A/F Control Characteristics of the 5 Liter Central Fuel Injection Engine&rdquo;, SAE 810494.</b> Where the X-τ wall-film model comes from.
        <br /><br /><b className={styles.em}>G. Banish, <i>Engine Management: Advanced Tuning</i> (CarTech, 2007).</b> A working tuner&apos;s book on the whole calibration: the air model first, then fuel, then spark, then the rest, which is the order article 42 follows.
        <br /><br /><b className={styles.em}>J. B. Heywood, <i>Internal Combustion Engine Fundamentals</i>.</b> The engine side of all of it, including why a spark needs more voltage the denser the gas across the gap.
      </Article>

      <Article g="how" title="34. What this simulator simplifies">
        <b className={styles.em}>In short:</b> most directions are right and most sizes are close, with known exceptions listed here. This is a teaching model, not a replacement for a real dyno. Most of the app&apos;s own figures below are checked by its tests; the real-engine figures come from published sources, listed in the project&apos;s docs/accuracy.md.
        <br /><br /><b className={styles.em}>Checked and close to real engines:</b> full-throttle mixture (each engine&apos;s own factory mixture, λ 0.76–1.0, read from stock calibrations and logs), timing, how late the burn lands, torque per litre, friction, the air and fuel each horsepower takes, how much a rich mixture cools the exhaust, and how much power boost adds with and without an intercooler. Twenty-four of the twenty-five factory engines make their published power within about 5% (the GM 4.8 truck V8 reads 8% over), and every one is within a few horsepower of its peak within 500 RPM of where its maker says. The BMW and VW turbo engines land on their rated torque because their engine computers hold it there by trimming boost, as the real cars&apos; do; the engine underneath makes more (the N54 about 11% more, as measured stock ones do), and raising that limit is part of tuning one.
        <br /><br /><b className={styles.em}>Fuel used per horsepower.</b> The presets burn about 0.38–0.57 lb of fuel per horsepower-hour at full throttle (the rich GM trucks and the Subaru STI the most, the stoichiometric direct-injection turbo engines the least, too little: measured turbo engines burn more than these do at full boost) and make 8.9–11.1 hp per lb/min of air. Real NA engines use about 0.45–0.50 (the best modern ones about 0.42), turbo engines about 0.50–0.60, and the rule of thumb is 10–11 hp per lb/min. The app used to read 10–15% more power per pound of air than that, because it gave a rich flame credit for heat its leftover carbon monoxide and hydrogen never release; it now works that chemistry out, and the gap closed. Turbo engines still read a little light on fuel, so leave injector headroom on a real car.
        <br /><br /><b className={styles.em}>Turbos come in a little late.</b> Below 2000 RPM the factory turbo engines make from 1% more to 24% less torque than the makers&apos; published figures (it was 16–54% until the app learned two things: how a real engine fills its cylinders at low speed, now worked out valve by valve from the engine&apos;s own cams and ports, and the exhaust pulse each cylinder hands the turbine when its valve opens). What is left is mostly spark: at full boost and low speed the app&apos;s knock limit holds them near top dead centre. A big single turbo comes on about where owners see it: on a 2JZ asked for 18 psi, by 3200 RPM on the Small or Medium turbine and 3900 on the Large. A dyno pull works out each speed as if the engine were held there, so the turbo&apos;s own weight delays boost only on the engine stand.
        <br /><br /><b className={styles.em}>Exhaust temperature reads low at full throttle.</b> About 695–785 °C on an NA engine and 740–840 °C boosted, where production turbos run up to about 950 °C at the turbine. It moves the right way: richer cools it, about 60 °C from 13.5 to 11:1, and retarded spark heats it. It peaks near λ 0.95, a little richer than a real engine&apos;s, which peaks at or just lean of stoichiometric.
        <br /><br /><b className={styles.em}>The factory compressors&apos; maps are estimated.</b> The charge heats at the compressor&apos;s efficiency where it is running, so a turbo pushed into surge or choke makes hotter air and loses density and knock margin, as a real one does. The BMW N54&apos;s surge and choke flows come from Mitsubishi&apos;s catalogue, and the others are scaled from it by inducer size or estimated. The peak efficiency (76%) and where it sits on the map are typical figures, not ones published for these turbos.
        <br /><br /><b className={styles.em}>Cylinder pressure under boost.</b> The factory turbo engines peak at about 63–99 bar here (the low-compression STI the lowest); practitioners quote about 100–120 for real ones.
        <br /><br /><b className={styles.em}>Best power, where a real engine has it.</b> With spark at its best, this model makes its most power near λ 0.92, on a broad top from about 0.88 to 0.95, and about 4% less at stoichiometric; a real engine is best at about λ 0.86–0.91 and loses 3–5% there. Two things put it there: burning turns the charge into more molecules than it started as, a rich charge most of all, which pushes harder on the piston; and the hottest flames break water and carbon dioxide apart, holding back energy until late in the stroke. Very rich costs power, as it should: about 7% from λ 0.88 to 0.70.
        <br /><br /><b className={styles.em}>Best-torque timing.</b> The advisors aim for the textbook best-torque timing (the burn half done 8–10° after top dead centre). The model&apos;s own torque usually peaks about 3° later (occasionally much more, mostly at low RPM); following the advice costs under 3%.
        <br /><br /><b className={styles.em}>Cold starts on E85.</b> Flood an engine with fuel and it cranks without firing, as a real one does. But ethanol&apos;s reluctance to evaporate in the cold is not modelled: a real E85 engine is hard to start in freezing weather (which is why winter E85 is blended down to around E70), while here it starts like gasoline.
        <br /><br /><b className={styles.em}>Superchargers land near real kits.</b> About 7 psi on an intercooled engine adds about 44% here; published kits of that boost add 35–50% at the crank (ProCharger quotes 40–44%).
        <br /><br /><b className={styles.em}>Nitrous adds about its rating.</b> A 50, 100 or 150 shot adds 1.0–1.1 times its rating at the crank here, inside what measured 150 shots make (about 0.9–1.15). The flow through the jet is priced as plain liquid through an orifice; real nitrous starts boiling in the jet, which the kit makers&apos; charts account for and this does not. The extra oxygen speeds only the start of the burn here, by an estimated amount. The bottle is one liquid temperature and a wall: a real bottle chills at the liquid&apos;s surface first, so its pressure can sag faster at the start of a pass than it does here.
        <br /><br /><b className={styles.em}>Idle and overrun.</b> Warm idle reads about 25–31 kPa of manifold pressure here, at the low end of what real engines show (about 30–45). With the throttle shut at high RPM it holds about 15–30 kPa. The exhaust also reads cold at idle.
        <br /><br /><b className={styles.em}>Boost, charge heat and stock timing on turbo cars.</b> The factory turbo engines reach their rating here on less boost than real ones: a stock N54 on about 6.5 psi, where one was logged at 8.75. That is because the burn here turns 7&ndash;9% too much of the fuel into work, and the ratings were matched on it. The N54, Golf and STI intercoolers use measured figures; the others are taken as 70% effective. None heat soaks during a pull, which is kind to them. The N54 and B58 M0 follow logged cars&apos; full-throttle timing; most of the other turbo engines&apos; is an estimate.
        <br /><br /><b className={styles.em}>Knocking can read a little high.</b> Add 8° to a clean turbo tune and the dyno here can show 2–3% more power, because the knock control holds the engine about 1° under its limit while a clean tune leaves 2–5°. That is spare timing, not power from knock: the same engine timed right up to its limit without knocking makes as much. On a real engine every one of those knocks also wears the pistons, and the tune score marks it down for that.
        <br /><br /><b className={styles.em}>What a tune is worth.</b> On stock parts a tune gains more here than on a real GM 4.8 or 6.0 truck V8 or a BMW B58, and about half of what real dyno sheets show on the FA20D, the VQ35HR and the VQ35DE Rev-Up.
        <br /><br /><b className={styles.em}>Wheel horsepower.</b> The app takes a flat 15% off for the drivetrain. Real dynos vary: a stock 350Z reads 22–28% under its rating, while BMW&apos;s and VW&apos;s turbo engines often read close to their rating, because they are rated low.
        <br /><br /><b className={styles.em}>What to do:</b> use the directions (what knocks, what leans out, which way a change moves power) to learn what to look for, and treat the numbers as estimates. On a real car, a real dyno and a real wideband have the last word.
      </Article>

      <Article g="engine" title="35. Superchargers: boost off the crank">
        <b className={styles.em}>In short:</b> a supercharger is a compressor turned by a belt from the crank. It has no turbine to spool, so its boost is there as soon as the throttle opens, and the crank pays for every psi of it.
        <br /><br /><b className={styles.em}>Roots and twin-screw.</b> Both move a fixed volume of air every turn (an Eaton M90 1.47 L, a TVS R1900 1.9 L, a Whipple 2.9 L), and the manifold pressure rises until the engine swallows exactly what the blower pumps. So they make boost from just off idle. A Roots does not compress the air inside itself and runs about 50–55% efficient; a TVS reaches about 75% and a twin-screw 78%, which is less heat in the charge and less power to drive them at the same boost.
        <br /><br /><b className={styles.em}>Centrifugal.</b> A ProCharger is a turbo compressor driven through a belt and a 4.1:1 step-up gearbox, up to 65,000 rpm at the impeller. Its pressure comes from tip speed, so boost climbs with RPM and peaks at redline: little down low, a lot at the top.
        <br /><br /><b className={styles.em}>The pulley is the boost control.</b> There is no wastegate. Crank pulley over blower pulley is the ratio: a smaller blower pulley spins it faster and makes more boost, until the blower passes its rated speed. Past that it is wear and a thrown belt, and the pull log says so.
        <br /><br /><b className={styles.em}>The cost.</b> The power to compress the air comes off the crank: about 20–50 hp at modest boost on the engines here, more than a hundred on big boost. That is what you pay for having no lag.
        <br /><br /><b className={styles.em}>What to do:</b> fit one on BUILD › INDUCTION and start with the starter pulley (about 8 psi). The stock spark table was never tuned for boost, so take timing out of the boost rows on TUNE › SPARK, then pull and read the log. Raise the ratio a step at a time, watching knock, blower speed and injector duty.
      </Article>

      <Article g="engine" title="36. Nitrous oxide: oxygen from a bottle">
        <b className={styles.em}>In short:</b> nitrous oxide is 36% oxygen by weight, against air&apos;s 23%. Spray it in with fuel to match and the engine burns more fuel in the same cylinders. It also comes apart as it heats, releasing heat of its own, and boils in the intake, chilling the charge.
        <br /><br /><b className={styles.em}>The shot.</b> A &ldquo;100 shot&rdquo; is a jet sized to add about 100 hp. It flows 5–6 lb of nitrous a minute, so a 10 lb bottle is a handful of passes. A <b className={styles.em}>wet</b> kit sprays its own fuel through a second jet; a <b className={styles.em}>dry</b> kit sprays nitrous only and the ECU adds the fuel through the injectors, which must have room for it.
        <br /><br /><b className={styles.em}>The bottle.</b> Nitrous is stored as a liquid under its own vapour pressure, set by temperature, not by how full it is: about 590 psi at 50 °F, 760 at 70 °F, 920 at 85 °F. The jets are sized for 900–950 psi, so a cold bottle flows short. Spraying makes some of what is left boil to fill the room the spray left, and that cools the bottle, so pressure falls through a pass, far more when the bottle is nearly empty and there is little liquid left to share the cooling. That is why racers run bottle heaters: not to hold the pressure mid-pass, which they are too slow to do, but to start every pass at the same pressure. A wet kit&apos;s fuel does not follow the bottle, so the kit&apos;s own mixture runs rich when the bottle is cold and lean when it is hot.
        <br /><br /><b className={styles.em}>Fuel while it sprays.</b> The nitrous arrives as vapour and takes up room the air would have had. An ECU that works out its air from MAP and the VE table (speed density) cannot see that, so it keeps fuelling for air that is not there, and with a wet kit&apos;s own fuel on top the engine runs richer than either is jetted for. It is worst low in the rev range, where the nitrous is the biggest share of the charge. Fix it with <b className={styles.em}>Fuel correction while spraying</b> on TUNE › NITROUS, not with VE or the AFR table: those are right the moment the nitrous stops. The pull log suggests the number. Nitrous tuners aim for about 11.5–12:1 while it sprays. Closed loop stands down while it sprays, as on a real ECU, so the trims do not learn it.
        <br /><br /><b className={styles.em}>Timing.</b> More oxygen burns hotter and pushes cylinder pressure up, so the knock limit drops while it sprays. The rule of thumb is about 2° out for every 50 hp of shot, set on TUNE › NITROUS as the retard while spraying; on pump fuel it can take more, most at the bottom of the spray window, which is why kits start spraying well up the rev range and big shots want race fuel.
        <br /><br /><b className={styles.em}>The window.</b> The controller sprays only at full throttle, on a warm engine, between two speeds. Too low in the rev range and a big shot spikes cylinder pressure and can backfire through the intake; too close to the limiter and a fuel cut leaves oxygen with nothing to burn. A progressive controller ramps the shot in rather than hitting the tyres and the crank with all of it at once.
        <br /><br /><b className={styles.em}>What to do:</b> fit a kit on BUILD › INDUCTION with the heater on, check the window and retard on TUNE › NITROUS, arm it, and pull. Watch the mixture while it sprays: a lean nitrous mixture melts a piston in seconds, which is what the lean cut is for.
      </Article>
      <LearnDeep />
      <LearnWeek onSandbox={onSandbox} />
    </div>
    </LearnShelf.Provider>
  );
  if (bare) return body;
  return (
    <BuildSection
      active={active} onClick={() => onToggle('learn')}
      icon={BookOpen} label="Learn How It Works"
      sub="Plain-language guide to engine tuning"
    >
      {body}
    </BuildSection>
  );
}

export const LearnScreen = React.memo(LearnScreenInner);
