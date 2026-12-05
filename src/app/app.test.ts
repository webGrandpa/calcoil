import { describe, expect, it, vi } from 'vitest';
import { computeAll, resolveDensity } from '../core/calc';
import { buildReport } from '../report/ullageReport';
import { deriveJob, tankState } from './derive';
import { reportInputOf } from './report';
import { href, parent, parse } from './router';
import type { Route } from './router';
import {
  defaultSettings,
  emptyReading,
  jobTanks,
  loadStore,
  migrate,
  newJob,
  normalizeStore,
  parseBackup,
  relayoutVessel,
  saveStore,
  storeFromText,
  STORE_KEY,
  UNREADABLE_KEY,
} from './store';
import type { Job, Vessel } from './store';
import { findVessels, vesselNamed, withTankRh } from './vessels';
import { makeLock, opensLock } from './lock';
import { tankCode } from '../core/ship';

describe('router', () => {
  const routes: Route[] = [
    { name: 'jobs' },
    { name: 'job', id: 'a1' },
    { name: 'cargo', id: 'a1' },
    { name: 'stage', id: 'a1', stage: 'initial' },
    { name: 'stage', id: 'a1', stage: 'final' },
    { name: 'tank', id: 'a1', stage: 'final', tank: 't 9' },
    { name: 'shore', id: 'a1' },
    { name: 'report', id: 'a1' },
    { name: 'vessels' },
    { name: 'vessel', id: 'v1' },
    { name: 'calc' },
    { name: 'settings' },
  ];
  it('parses what it writes', () => {
    for (const r of routes) expect(parse(href(r))).toEqual(r);
  });
  it('falls back to the job list on anything unknown', () => {
    expect(parse('')).toEqual({ name: 'jobs' });
    expect(parse('#/nope/x')).toEqual({ name: 'jobs' });
  });
  it('survives a broken escape in the address', () => {
    expect(parse('#/job/%E0%A4%A')).toEqual({ name: 'job', id: '%E0%A4%A' });
  });
  it('walks up one level', () => {
    expect(parent({ name: 'tank', id: 'a', stage: 'final', tank: 't' })).toEqual({ name: 'stage', id: 'a', stage: 'final' });
    expect(parent({ name: 'stage', id: 'a', stage: 'final' })).toEqual({ name: 'job', id: 'a' });
    expect(parent({ name: 'vessel', id: 'v' })).toEqual({ name: 'vessels' });
  });
});

const vessel: Vessel = {
  id: 'v',
  name: 'TEST TANKER',
  imo: '',
  pairs: 1,
  centre: false,
  slops: false,
  tanks: [
    { id: 'p', row: 1, side: 'P', slop: false, rh: '12.000' },
    { id: 's', row: 1, side: 'S', slop: false, rh: '12.000' },
  ],
};

function loadedJob(): Job {
  const j = newJob('v', defaultSettings(), { op: 'load', mass: 'air', standard: 'api2004' });
  j.cargo = { ...j.cargo, source: 'lab15', density: '840.6' };
  const full = (tov: string) => ({ ...emptyReading(), ull: ['2.000', '2.002'], tovMode: 'direct' as const, tov, temps: ['20', '20.4'] });
  j.ship.initial.readings = { p: { ...emptyReading(), empty: true }, s: { ...emptyReading(), empty: true } };
  j.ship.final.readings = { p: full('1000'), s: full('1200') };
  return j;
}

describe('deriveJob', () => {
  it('gives the loaded quantity once both stages are complete', () => {
    const j = loadedJob();
    const v = deriveJob(j, vessel);
    expect(v.steps.cargo).toBe('done');
    expect(v.steps.initial).toBe('done');
    expect(v.steps.final).toBe('done');
    expect(v.shipReady).toBe(true);
    const dens = resolveDensity({ source: 'lab15', value: 840.6, hydroCal: 20, meniscus: 0 }, 'product');
    const ref = computeAll(dens, [
      { id: 'p', name: '1P', tov: 1000, water: 0, t: 20.2 },
      { id: 's', name: '1S', tov: 1200, water: 0, t: 20.2 },
    ]);
    expect(v.ship.api2004.mtAir).toBeCloseTo(ref.api2004.totals.mtAir as number, 6);
    expect(v.ship.api2004.gsv).toBeCloseTo(ref.api2004.totals.gsv as number, 6);
  });

  it('shows empty, started and untouched tanks apart', () => {
    const j = loadedJob();
    j.ship.final.readings.s = { ...emptyReading(), ull: ['2.000'] };
    const v = deriveJob(j, vessel);
    expect(tankState(v.initial.tanks.p)).toBe('empty');
    expect(tankState(v.final.tanks.p)).toBe('ready');
    expect(tankState(v.final.tanks.s)).toBe('part');
    expect(v.steps.final).toBe('part');
    expect(v.shipReady).toBe(false);
    j.ship.final.readings = {};
    expect(tankState(deriveJob(j, vessel).final.tanks.p)).toBe('todo');
  });

  it('compares with a B/L typed by hand on the job’s mass basis', () => {
    const j = { ...loadedJob(), blMode: 'manual' as const, bl: '1840' };
    const v = deriveJob(j, vessel);
    expect(v.bl).toBe(1840);
    expect(v.compare.ratio).toBeCloseTo((v.ship.api2004.mtAir as number) / 1840, 9);
    expect(v.steps.shore).toBe('done');
  });

  it('takes the B/L from shore tanks: before − after when loading', () => {
    const j = loadedJob();
    j.shore = [
      { id: 'r1', name: 'T-1', before: { tov: '5000', water: '0', t: '20' }, after: { tov: '2800', water: '0', t: '20' } },
    ];
    const v = deriveJob(j, vessel);
    expect(v.shore.complete).toBe(true);
    const dens = resolveDensity({ source: 'lab15', value: 840.6, hydroCal: 20, meniscus: 0 }, 'product');
    const one = (tov: number) => computeAll(dens, [{ id: 'x', name: 'x', tov, water: 0, t: 20 }]).api2004.totals.mtAir as number;
    expect(v.bl).toBeCloseTo(one(5000) - one(2800), 6);
  });

  it('gives no B/L until every shore tank has both gaugings', () => {
    const j = loadedJob();
    // "After" not typed yet: the whole tank must not be shown as delivered.
    j.shore = [{ id: 'r1', name: 'T-1', before: { tov: '5000', water: '0', t: '20' }, after: { tov: '', water: '', t: '' } }];
    let v = deriveJob(j, vessel);
    expect(v.shore.complete).toBe(false);
    expect(v.bl).toBeNull();
    expect(v.compare.ratio).toBeNull();
    expect(v.steps.shore).toBe('part');
    // A tank just added, nothing typed.
    j.shore = [{ id: 'r1', name: '', before: { tov: '', water: '', t: '' }, after: { tov: '', water: '', t: '' } }];
    v = deriveJob(j, vessel);
    expect(v.bl).toBeNull();
    expect(v.steps.shore).toBe('part');
    // A tank emptied completely is typed as 0 and needs no temperature.
    j.shore = [{ id: 'r1', name: 'T-1', before: { tov: '5000', water: '', t: '20' }, after: { tov: '0', water: '', t: '' } }];
    v = deriveJob(j, vessel);
    expect(v.shore.complete).toBe(true);
    expect(v.bl).toBeGreaterThan(4000);
    expect(v.steps.shore).toBe('done');
  });

  it('discharge: no figure until the quantity before discharge is gauged', () => {
    const j = { ...loadedJob(), op: 'discharge' as const };
    j.ship.initial.readings = {};
    let v = deriveJob(j, vessel);
    expect(v.shipReady).toBe(false);
    expect(v.ship.api2004.mtAir).toBeNull();
    // Before: 1000 + 1200 m³ (the "final" readings of loadedJob); after: both tanks dry.
    j.ship.initial.readings = j.ship.final.readings;
    j.ship.final.readings = { p: { ...emptyReading(), empty: true }, s: { ...emptyReading(), empty: true } };
    v = deriveJob(j, vessel);
    expect(v.shipReady).toBe(true);
    expect(v.ship.api2004.mtAir).toBeGreaterThan(1800);
  });

  it('builds the Excel report from a job', () => {
    const j = loadedJob();
    const v = deriveJob(j, vessel);
    const inp = reportInputOf(j, vessel, v);
    expect(inp).not.toBeNull();
    const bytes = buildReport(inp!);
    expect(bytes[0]).toBe(0x50); // PK — a zip container
    expect(bytes.length).toBeGreaterThan(3000);
  });
});

describe('vessel layout', () => {
  const big: Vessel = {
    id: 'v',
    name: 'SIX TANKS',
    imo: '',
    pairs: 3,
    centre: false,
    slops: true,
    tanks: [
      ...[1, 2, 3].flatMap((row) => (['P', 'S'] as const).map((side) => ({ id: `${row}${side}`, row, side, slop: false, rh: '15.000' }))),
      { id: 'sp', row: 4, side: 'P', slop: true, rh: '9.500' },
      { id: 'ss', row: 4, side: 'S', slop: true, rh: '9.500' },
    ],
  };
  const full = (tov: string) => ({ ...emptyReading(), ull: ['2.000', '2.000'], tovMode: 'direct' as const, tov, temps: ['20'] });
  const finished = (): Job => {
    const j = newJob('v', defaultSettings(), { op: 'load', mass: 'air', standard: 'api2004' });
    j.cargo = { ...j.cargo, source: 'lab15', density: '840.6' };
    for (const t of big.tanks) {
      j.ship.initial.readings[t.id] = { ...emptyReading(), empty: true };
      j.ship.final.readings[t.id] = full('1000');
    }
    return j;
  };

  it('a finished job keeps its total when a row is taken out of the vessel', () => {
    const j = finished();
    const before = deriveJob(j, big);
    const less = relayoutVessel(big, { pairs: 2 }, [j]);
    expect(less.tanks.map(tankCode)).toEqual(['1P', '1S', '2P', '2S', 'SLOP P', 'SLOP S']);
    expect(less.removed?.map(tankCode)).toEqual(['3P', '3S']);
    const after = deriveJob(j, less);
    expect(after.ship.api2004.mtAir).toBeCloseTo(before.ship.api2004.mtAir as number, 9);
    expect(after.steps.final).toBe('done');
    // The job lists the tanks it gauged in plan order, slops after the last row it knows.
    expect(jobTanks(j, less).map((d) => `${tankCode(d)}@${d.row}`)).toEqual(['1P@1', '1S@1', '2P@2', '2S@2', '3P@3', '3S@3', 'SLOP P@4', 'SLOP S@4']);
    // A new job on the same vessel sees the new layout only.
    const fresh = newJob('v', defaultSettings());
    expect(jobTanks(fresh, less).map(tankCode)).toEqual(['1P', '1S', '2P', '2S', 'SLOP P', 'SLOP S']);
  });

  it('putting the row back restores the same tanks, with their reference heights', () => {
    const j = finished();
    const less = relayoutVessel(big, { pairs: 2 }, [j]);
    const back = relayoutVessel(less, { pairs: 3 }, [j]);
    expect(back.tanks).toEqual(big.tanks);
    expect(back.removed).toBeUndefined();
  });

  it('adding a pair moves the slop tanks aft; tanks nobody used are not kept', () => {
    const more = relayoutVessel(big, { pairs: 4 }, []);
    expect(more.tanks.filter((d) => d.slop).map((d) => d.row)).toEqual([5, 5]);
    expect(new Set(more.tanks.map((d) => `${d.row}${d.side}`)).size).toBe(more.tanks.length);
    // 4P/4S were just created: no reference height, no gaugings, so removing them leaves nothing behind.
    expect(relayoutVessel(more, { pairs: 3 }, []).removed).toBeUndefined();
  });
});

describe('vessel database', () => {
  const ship = (id: string, name: string, imo = ''): Vessel => ({
    id,
    name,
    imo,
    pairs: 1,
    centre: false,
    slops: false,
    tanks: [
      { id: `${id}-1p`, row: 1, side: 'P', slop: false, rh: '' },
      { id: `${id}-1s`, row: 1, side: 'S', slop: false, rh: '' },
    ],
  });
  const fleet = [ship('a', 'STAR 10', '9321483'), ship('b', 'M/T Black Star'), ship('c', 'STAR 12'), ship('d', 'AZOV')];
  const names = (vs: Vessel[]) => vs.map((v) => v.name);
  const jobAt = (vesselId: string, createdAt: number): Job => ({ ...newJob(vesselId, defaultSettings()), createdAt });

  it('finds a saved vessel by the name as it is being typed', () => {
    expect(names(findVessels(fleet, [], 'star'))).toEqual(['STAR 10', 'STAR 12', 'M/T Black Star']);
    // Case, spaces and punctuation do not matter; the exact name comes first.
    expect(names(findVessels(fleet, [], 'star-12'))).toEqual(['STAR 12']);
    expect(names(findVessels(fleet, [], 'mt black'))).toEqual(['M/T Black Star']);
    expect(names(findVessels(fleet, [], '9321'))).toEqual(['STAR 10']);
    expect(findVessels(fleet, [], 'nord')).toEqual([]);
  });

  it('nothing typed: the vessels gauged most recently come first', () => {
    const jobs = [jobAt('d', 100), jobAt('c', 300), jobAt('d', 200)];
    expect(names(findVessels(fleet, jobs, '  '))).toEqual(['STAR 12', 'AZOV', 'M/T Black Star', 'STAR 10']);
  });

  it('knows whether a typed name is already in the database', () => {
    expect(vesselNamed(fleet, ' star 10 ')?.id).toBe('a');
    expect(vesselNamed(fleet, 'STAR 1')).toBeNull();
    expect(vesselNamed(fleet, '')).toBeNull();
  });

  it('a reference height typed while gauging is kept for the vessel: the next job finds it', () => {
    const first = jobAt('a', 1);
    first.ship.final.readings['a-1p'] = { ...emptyReading(), ull: ['2.000', '2.000'] };
    const saved = withTankRh(fleet[0], 'a-1p', '15.250');
    expect(saved.tanks.map((d) => d.rh)).toEqual(['15.250', '']);
    expect(deriveJob(first, saved).final.tanks['a-1p'].innage).toBe(13.25);
    // A later job on her has nothing gauged yet, and already knows the height.
    expect(deriveJob(jobAt('a', 2), saved).defs.find((d) => d.id === 'a-1p')?.rh).toBe(15.25);
    // A tank taken out of the layout keeps its own figure.
    const cut: Vessel = { ...fleet[0], tanks: [fleet[0].tanks[0]], removed: [fleet[0].tanks[1]] };
    expect(withTankRh(cut, 'a-1s', '9.5').removed?.[0].rh).toBe('9.5');
  });
});

describe('vessel lock', () => {
  it('opens with the password it was made with, and with nothing else', async () => {
    const lock = await makeLock('batumi-25');
    expect(await opensLock(lock, 'batumi-25')).toBe(true);
    expect(await opensLock(lock, 'Batumi-25')).toBe(false);
    expect(await opensLock(lock, '')).toBe(false);
    // Only a salted hash is kept: the same password gives a different record each time.
    expect(JSON.stringify(lock)).not.toContain('batumi');
    expect((await makeLock('batumi-25')).hash).not.toBe(lock.hash);
  });

  it('is kept with the settings and in a backup file; a damaged lock counts as none', async () => {
    const lock = await makeLock('1234');
    const s = normalizeStore({ v: 2, vessels: [], jobs: [], settings: { vesselLock: lock } });
    expect(s.settings.vesselLock).toEqual(lock);
    expect(parseBackup(JSON.stringify(s)).settings.vesselLock).toEqual(lock);
    // A record that could never be opened must not shut editing for good.
    expect(normalizeStore({ settings: { vesselLock: { salt: 'zz', hash: 5 } } }).settings.vesselLock).toBeNull();
    expect(normalizeStore({}).settings.vesselLock).toBeNull();
  });
});

describe('stored data', () => {
  const stub = (mem: Map<string, string>) =>
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    });

  it('fills in what an older or hand-edited record lacks, so every screen can open it', () => {
    const s = normalizeStore({
      v: 2,
      vessels: [vessel, { name: 'no id' }, null],
      jobs: [
        { id: 'j', vesselId: 'v', op: 'discharge', cargo: { density: 840.6 }, ship: { final: { readings: { p: { tov: 1000, tovMode: 'direct', temps: [20] } } } } },
        { vesselId: 'v' },
        'junk',
      ],
    });
    expect(s.vessels).toHaveLength(1);
    expect(s.jobs).toHaveLength(1);
    const j = s.jobs[0];
    expect(j.shore).toEqual([]);
    expect(j.cargo.density).toBe('840.6');
    expect(j.ship.final.readings.p).toMatchObject({ tov: '1000', temps: ['20'], ull: ['', ''], empty: false });
    expect(j.report.location).toBe(defaultSettings().report.location);
    const v = deriveJob(j, s.vessels[0]); // threw "Cannot read properties of undefined" before
    expect(v.final.measured).toBe(1);
    // A sound store comes through unchanged.
    const sound = { v: 2 as const, vessels: [vessel], jobs: [loadedJob()], settings: defaultSettings(), calc: s.calc };
    expect(normalizeStore(JSON.parse(JSON.stringify(sound)))).toEqual(sound);
  });

  it('repairs slop tanks saved in the same row as a numbered pair', () => {
    const tanks = [
      { id: 'a', row: 1, side: 'P', slop: false, rh: '' },
      { id: 'b', row: 1, side: 'S', slop: false, rh: '' },
      { id: 'c', row: 2, side: 'P', slop: false, rh: '' },
      { id: 'd', row: 2, side: 'S', slop: false, rh: '' },
      { id: 'e', row: 2, side: 'P', slop: true, rh: '' },
      { id: 'f', row: 2, side: 'S', slop: true, rh: '' },
    ];
    const s = normalizeStore({ v: 2, vessels: [{ id: 'v', name: 'X', pairs: 2, centre: false, slops: true, tanks }], jobs: [] });
    expect(s.vessels[0].tanks.filter((d) => d.slop).map((d) => d.row)).toEqual([3, 3]);
  });

  it('keeps text it cannot read instead of overwriting it', () => {
    const mem = new Map<string, string>([[STORE_KEY, '{"v":2,"vessels":[{"id":"v"']]);
    stub(mem);
    const s = loadStore();
    expect(s.vessels).toEqual([]);
    expect(saveStore(s)).toBe(true); // what the app does right after loading
    expect(mem.get(UNREADABLE_KEY)).toBe('{"v":2,"vessels":[{"id":"v"');
    vi.unstubAllGlobals();
  });

  it('reads what another window of the app saved, and ignores text that is not a store', () => {
    const mem = new Map<string, string>();
    stub(mem);
    const mine = normalizeStore({ v: 2, vessels: [{ id: 'v', name: 'MT A', pairs: 2, centre: false, slops: true }], jobs: [] });
    expect(saveStore(mine)).toBe(true);
    const text = mem.get(STORE_KEY)!;
    const theirs = storeFromText(text)!;
    expect(theirs.vessels[0].name).toBe('MT A');
    // read and written again it is the same text, so two windows do not keep answering each other
    expect(JSON.stringify(theirs)).toBe(text);
    expect(storeFromText('{"v":2,"vessels":[{"id"')).toBeNull();
    expect(storeFromText('[1,2]')).toBeNull();
    expect(storeFromText(null)).toBeNull();
    vi.unstubAllGlobals();
  });

  it('reports a save the phone refused', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    });
    expect(saveStore(normalizeStore({}))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('reads a backup file and refuses anything else', () => {
    const file = JSON.stringify({ v: 2, vessels: [vessel], jobs: [loadedJob()], settings: defaultSettings() });
    const s = parseBackup(file);
    expect(s.vessels[0].name).toBe('TEST TANKER');
    expect(s.jobs).toHaveLength(1);
    expect(() => parseBackup('{"hello":1}')).toThrow();
    expect(() => parseBackup('not json')).toThrow();
  });
});

describe('migrate', () => {
  it('brings over the calculator and the old vessels', () => {
    const mem = new Map<string, string>();
    mem.set(
      'calcoil-v1',
      JSON.stringify({ lang: 'ru', theme: 'dark', standard: 'astm1980', density: '0.8450', tanks: [{ id: 'a', name: 'R5', tov: '10', water: '0', t: '12' }] }),
    );
    mem.set(
      'calcoil-ship-v1',
      JSON.stringify({
        vessels: [{ id: 'v', name: 'OLD', pairs: 1, centre: false, slops: false, tanks: vessel.tanks }],
        ops: { v: { op: 'discharge', initial: { draftF: '9', draftA: '10', listDeg: '', listSide: 'P', readings: {} }, bl: '1000', report: { grade: 'ULSD' } } },
      }),
    );
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: () => {} });
    const s = migrate();
    vi.unstubAllGlobals();
    expect(s.settings.lang).toBe('ru');
    expect(s.settings.theme).toBe('dark');
    expect(s.calc.cargo.density).toBe('0.8450');
    expect(s.calc.tanks[0].name).toBe('R5');
    expect(s.vessels).toHaveLength(1);
    expect(s.jobs).toHaveLength(1);
    expect(s.jobs[0].op).toBe('discharge');
    expect(s.jobs[0].blMode).toBe('manual');
    expect(s.jobs[0].grade).toBe('ULSD');
    expect(s.jobs[0].ship.initial.draftF).toBe('9');
  });
});
