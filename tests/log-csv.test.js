/**
 * Reading a log from a real car. The files below are made up in the shapes logging tools write;
 * the channel names in the Subaru one are those Cobb's Accessport guide lists.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

const read = (text) => {
  const r = S.parseLogCsv(text);
  if ('error' in r) throw new Error(r.error);
  return r.table;
};
const open = (text) => {
  const table = read(text);
  const map = S.guessColumns(table);
  const r = S.importedDatalog(table, map, 'x.csv');
  if ('error' in r) throw new Error(r.error);
  return { table, map, ...r };
};
const named = (table, map) => Object.fromEntries(Object.entries(map).map(([c, id]) => [id, table.header[Number(c)]]));

describe('reading the file', () => {
  it('finds the header under lines of vehicle details, and a row of units under it', () => {
    const t = read('Log File\nVehicle: 350Z, blue\n\nOffset,Engine RPM,MAP\ns,rpm,kPa\n0,800,35\n0.1,900,36\n0.2,1000,38\n');
    expect(t.header).toEqual(['Offset', 'Engine RPM', 'MAP']);
    expect(t.units).toEqual(['s', 'rpm', 'kPa']);
    expect(t.rows).toEqual([[0, 800, 35], [0.1, 900, 36], [0.2, 1000, 38]]);
  });

  it('reads semicolons with decimal commas, where commas would split into more columns', () => {
    const rows = Array.from({ length: 30 }, (_, i) => `0,${10 + i};1,5;0,85`).join('\n');
    const t = read(`Time (s);Boost (bar);Lambda\n${rows}\n`);
    expect(t.header).toEqual(['Time', 'Boost', 'Lambda']);
    expect(t.rows[0]).toEqual([0.10, 1.5, 0.85]);
  });

  it('says why a file with decimal commas between commas cannot be read, rather than misreading it', () => {
    const rows = Array.from({ length: 30 }, (_, i) => `0,${10 + i},1,5,0,85`).join('\n');
    const r = S.parseLogCsv(`Time (s),Boost (bar),Lambda\n${rows}\n`);
    expect('error' in r && r.error).toMatch(/decimal commas/);
  });

  it('refuses what is not a log, in words', () => {
    expect(S.parseLogCsv('hello')).toHaveProperty('error');
    expect(S.parseLogCsv('a\nb\nc\nd')).toHaveProperty('error');
    expect(S.parseLogCsv('1,2\n3,4\n5,6\n7,8')).toHaveProperty('error');
    expect(S.parseLogCsv('Time,RPM\n\n,\n,\n,\n')).toHaveProperty('error');
  });

  it('reads clocks, dates, units after a figure, switches and thousands; leaves junk empty', () => {
    expect(S.readCell('1:02:03.5')).toBe(3723.5);
    expect(S.readCell('2026-12-01 00:01:03.25')).toBe(63.25);
    expect(S.readCell('14.7 psi')).toBe(14.7);
    expect(S.readCell('On')).toBe(1);
    expect(S.readCell('6,500')).toBe(6500);
    expect(S.readCell('6,5', true)).toBe(6.5);
    for (const junk of ['', 'n/a', '--', 'P0327']) expect(S.readCell(junk)).toBeNull();
  });

  it('thins a very long file evenly and says so', () => {
    const t = read(`Time,RPM\n${Array.from({ length: 45000 }, (_, i) => `${i / 100},${1000 + i}`).join('\n')}`);
    expect(t.thinned).toBe(3);
    expect(t.rows.length).toBe(15000);
  });
});

describe('which column is which', () => {
  it('a Subaru log: Fahrenheit, AFR, and knock written negative', () => {
    const { log, map, table } = open([
      'Time (sec),RPM (RPM),Boost (psi),Accel Position (%),AF Correction 1 (%),AF Learning 1 (%),Feedback Knock (°),Fine Knock Learn (°),AF Sens 1 Ratio (AFR),Comm Fuel Final (AFR),Ignition Timing (°),TD Boost Error (psi),Coolant Temp (F)',
      '0,3000,10,80,1,2,0,0,11,11,15,0.4,194', '0.1,3100,12,90,1,2,-1.4,0,12.1,11,14,0.2,194', '0.2,3200,14,99,1,2,-2.8,0,11.55,11,13,0.1,194'].join('\n'));
    expect(named(table, map)).toMatchObject({
      t: 'Time', rpm: 'RPM', boost: 'Boost', pedal: 'Accel Position', stft: 'AF Correction 1', ltft: 'AF Learning 1',
      knockRetard: 'Feedback Knock', sLambda: 'AF Sens 1 Ratio', lambdaTarget: 'Comm Fuel Final', timing: 'Ignition Timing',
    });
    const last = log.rows[2];
    expect(last.knockRetard).toBeCloseTo(2.8, 6);
    expect(last.sLambda).toBeCloseTo(11.55 / 14.7, 6);
    expect(last.fuelErr).toBeCloseTo(5, 6);
    expect(last.ect).toBeCloseTo(90, 6);
    // Worked out from the boost gauge, on a sea-level day.
    expect(last.sMap).toBeCloseTo(101.3 + 14 * 6.895, 0);
    // A column it cannot place keeps its own name and its figures.
    expect(log.channels.find((c) => c.label === 'TD Boost Error')).toBeTruthy();
  });

  it('this program\'s own dyno sheet: the spark that ran, not the one asked for, and no knock threshold taken for a signal', () => {
    const { log, map, table } = open([
      'rpm,hp,torque_lbft,map_kpa,boost_psi,timing_commanded_deg,timing_actual_deg,afr_commanded,afr_actual,knock_pull_deg,knock_threshold_deg,ltft_pct',
      '2000,60,157,98,0,20,20,13,13.2,0,31,0', '2100,64,160,98,0,21,19,13,13.1,2,30,0', '2200,68,162,98,0,22,22,13,13,0,30,0'].join('\n'));
    expect(log.x).toBe('rpm');
    expect(named(table, map)).toMatchObject({ timing: 'timing_actual', timingAsked: 'timing_commanded', knockRetard: 'knock_pull', sLambda: 'afr_actual', lambdaTarget: 'afr_commanded', hp: 'hp', torqueLbft: 'torque' });
    expect(Object.values(map)).not.toContain('knockV');
    expect(table.units[table.header.indexOf('map')]).toBe('kpa');
  });

  it('this program\'s own live log comes back channel for channel', () => {
    // One label holds a comma: written bare, it moved every column after it by one.
    const cols = S.LOG_CHANNELS;
    expect(cols.some((c) => c.label.includes(','))).toBe(true);
    const table = read(S.logToCsv([0, 1, 2].map((k) => Object.fromEntries(cols.map((c, i) => [c.id, c.id === 't' ? k * 0.05 : i + k]))), cols));
    const map = S.guessColumns(table);
    cols.forEach((c, i) => expect(map[i], c.label).toBe(c.id));
  });

  it('milliseconds, bar, inches of mercury, newton metres and kilowatts are converted and named', () => {
    const table = read('Time,MAP (bar),RPM,Torque (Nm),Power (kW)\n0,1,2000,300,100\n40,1.2,2100,310,101\n80,1.5,2200,320,102');
    const r = S.importedDatalog(table, S.guessColumns(table), 'x');
    if ('error' in r) throw new Error(r.error);
    expect(r.log.rows[1].t).toBeCloseTo(0.04, 9);
    expect(r.log.rows[2].sMap).toBeCloseTo(150, 6);
    expect(r.log.rows[0].torqueLbft).toBeCloseTo(221.3, 1);
    expect(r.log.rows[0].hp).toBeCloseTo(134.1, 1);
    expect(r.notes.find((n) => n.column === 'Time')?.as).toBe('milliseconds');
    expect(S.conversionFor('sMap', 'inHg', [29]).to(29.92)).toBeCloseTo(101.3, 1);
  });

  it('the player can correct the guess, and is told what is missing', () => {
    const table = read('a,b\n0,1000\n1,2000\n2,3000');
    expect(S.importedDatalog(table, S.guessColumns(table), 'x')).toHaveProperty('error');
    const r = S.importedDatalog(table, { 0: 't', 1: 'rpm' }, 'x');
    expect('log' in r && r.log.rows.map((x) => x.rpm)).toEqual([1000, 2000, 3000]);
  });

  it('two recordings in one file run end to end, never backwards', () => {
    const { log } = open('Time,RPM\n5,1000\n6,1100\n0,1200\n1,1300\n');
    const t = log.rows.map((r) => r.t);
    expect(t[0]).toBe(0);
    for (let i = 1; i < t.length; i += 1) expect(t[i]).toBeGreaterThanOrEqual(t[i - 1]);
    expect(t.at(-1)).toBe(2);
  });
});

describe('an imported log on a table\'s cells', () => {
  it('puts the trims back into the fuel error, leaves out a throttle stab, and says what is missing', () => {
    const rows = [[0, 40], [0.1, 40], [0.2, 90], [0.3, 90]].map(([t, map]) => `${t},2500,${map},0.95,1,10,3`).join('\n');
    const { log } = open(`Time (s),RPM,MAP (kPa),Lambda,Lambda target,STFT (%),Knock retard (°)\n${rows}`);
    const { fuel, knock, missing } = S.importedSamples(log);
    expect(missing).toEqual([]);
    expect(knock.length).toBe(4);
    expect(fuel.map((s) => s.load)).toEqual([40, 40, 90]);
    expect(fuel[0].value).toBeCloseTo((0.95 * 1.1 - 1) * 100, 6);
    expect(S.importedSamples(open('Time,RPM\n0,1\n1,2\n2,3').log).missing.length).toBe(2);
  });
});
