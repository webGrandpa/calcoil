/**
 * Everything the app keeps on the phone, in one object (localStorage "calcoil-v2"):
 * vessels with their tanks, jobs (one vessel call each), settings and the quick calculator.
 * Inputs stay as the strings the user typed; core/ converts them when it computes.
 */
import type { Commodity } from '../core/api2004';
import type { DensitySource, Standard } from '../core/calc';
import { parseNum } from '../core/parse';
import { layoutSlots, tankCode } from '../core/ship';
import type { Op, ShipTankDef, Side, TankReading } from '../core/ship';
import type { Lang } from '../i18n';
import { detectLang } from '../i18n';
import type { ThemePref } from '../theme';

/* ------------------------------------------------------------------ helpers */

let seq = 0;
export const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
/** Empty → NaN. */
export const num = (s: string | undefined) => (s === undefined || s.trim() === '' ? NaN : parseNum(s));
/** Typed something that is not a number. */
export const bad = (s: string | undefined) => s !== undefined && s.trim() !== '' && !Number.isFinite(parseNum(s));

export function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/* ------------------------------------------------------------------ vessels */

export interface TankDefDraft {
  id: string;
  row: number;
  side: Side;
  slop: boolean;
  /** Reference height from the ship's tables, m. */
  rh: string;
}

export interface Vessel {
  id: string;
  name: string;
  imo: string;
  pairs: number;
  centre: boolean;
  slops: boolean;
  tanks: TankDefDraft[];
  /**
   * Tanks taken out of the layout that still carry a reference height or gaugings. A job that gauged
   * them keeps showing them, and they come back with the same id when the layout grows again.
   */
  removed?: TankDefDraft[];
}

export const toDef = (d: TankDefDraft): ShipTankDef => ({ id: d.id, row: d.row, side: d.side, slop: d.slop, rh: num(d.rh) });

/** Slop tanks sit in the row after the last numbered one, whatever row they were saved with. */
export function placeSlops(tanks: TankDefDraft[]): TankDefDraft[] {
  const last = Math.max(0, ...tanks.filter((d) => !d.slop).map((d) => d.row));
  return tanks.map((d) => (d.slop && d.row !== last + 1 ? { ...d, row: last + 1 } : d));
}

/* ------------------------------------------------------------------ gauging */

export interface ReadingDraft {
  empty: boolean;
  orh: string;
  ull: string[];
  trim: string;
  list: string;
  tovMode: 'direct' | 'table';
  tov: string;
  u1: string;
  v1: string;
  u2: string;
  v2: string;
  water: string;
  fw: string;
  temps: string[];
}

export const emptyReading = (): ReadingDraft => ({
  empty: false,
  orh: '',
  ull: ['', ''],
  trim: '',
  list: '',
  tovMode: 'table',
  tov: '',
  u1: '',
  v1: '',
  u2: '',
  v2: '',
  water: '',
  fw: '',
  temps: [''],
});

/** Something was typed for this tank (a tank only marked empty adds nothing to a total). */
export function hasData(r: ReadingDraft | undefined): boolean {
  if (!r || r.empty) return false;
  return [r.orh, r.trim, r.list, r.tov, r.u1, r.v1, r.u2, r.v2, r.water, r.fw, ...r.ull, ...r.temps].some((x) => x.trim() !== '');
}

export const toReading = (r: ReadingDraft): TankReading => ({
  empty: r.empty,
  orh: num(r.orh),
  ullages: r.ull.map(num),
  trimMm: num(r.trim),
  listMm: num(r.list),
  tovMode: r.tovMode,
  tov: num(r.tov),
  table: { u1: num(r.u1), v1: num(r.v1), u2: num(r.u2), v2: num(r.v2) },
  waterInnage: num(r.water),
  fw: num(r.fw),
  temps: r.temps.map(num),
});

export type StageId = 'initial' | 'final';

export interface StageDraft {
  draftF: string;
  draftA: string;
  listDeg: string;
  listSide: 'P' | 'S';
  readings: Record<string, ReadingDraft>;
}

export const emptyStage = (): StageDraft => ({ draftF: '', draftA: '', listDeg: '', listSide: 'P', readings: {} });

/* ------------------------------------------------------------------ cargo, shore, report */

export interface CargoDraft {
  commodity: Commodity;
  source: DensitySource;
  density: string;
  densT: string;
  hydroCal: 15 | 20;
  meniscus: string;
}

export const defaultCargo = (): CargoDraft => ({
  commodity: 'product',
  source: 'lab15',
  density: '',
  densT: '20',
  hydroCal: 20,
  meniscus: '0',
});

export interface ShoreReading {
  tov: string;
  water: string;
  t: string;
}

export interface ShoreTankDraft {
  id: string;
  name: string;
  before: ShoreReading;
  after: ShoreReading;
}

export const emptyShore = (): ShoreReading => ({ tov: '', water: '', t: '' });

export interface ReportFields {
  location: string;
  port: string;
  terminalRep: string;
  surveyor: string;
  emailTo: string;
  sea: string;
  chiefOfficer: string;
}

export interface Job {
  id: string;
  createdAt: number;
  vesselId: string;
  op: Op;
  grade: string;
  berth: string;
  date: string;
  voyage: string;
  standard: Standard;
  mass: 'vac' | 'air';
  cargo: CargoDraft;
  ship: { initial: StageDraft; final: StageDraft };
  shore: ShoreTankDraft[];
  blMode: 'shore' | 'manual';
  bl: string;
  vef: string;
  report: ReportFields;
  sentAt: number | null;
}

/* ------------------------------------------------------------------ settings, calculator */

/** The password on editing saved vessels, kept as a salted hash (hex); see lock.ts. */
export interface VesselLock {
  salt: string;
  hash: string;
}

export interface Settings {
  lang: Lang;
  theme: ThemePref;
  standard: Standard;
  mass: 'vac' | 'air';
  report: Omit<ReportFields, 'chiefOfficer'>;
  /** Set: a saved vessel is changed or deleted only after the password is typed. */
  vesselLock: VesselLock | null;
}

export interface CalcTankDraft {
  id: string;
  name: string;
  tov: string;
  water: string;
  t: string;
}

export interface CalcDraft {
  standard: Standard;
  mass: 'vac' | 'air';
  cargo: CargoDraft;
  tanks: CalcTankDraft[];
}

export interface Store {
  v: 2;
  vessels: Vessel[];
  jobs: Job[];
  settings: Settings;
  calc: CalcDraft;
}

export const defaultSettings = (): Settings => ({
  lang: detectLang(),
  theme: 'system',
  standard: 'api2004',
  mass: 'air',
  report: { location: 'BATUMI OIL TERMINAL', port: 'BATUMI, GEORGIA', terminalRep: '', surveyor: '', emailTo: '', sea: 'CALM' },
  vesselLock: null,
});

export const defaultCalc = (): CalcDraft => ({
  standard: 'api2004',
  mass: 'vac',
  cargo: { ...defaultCargo(), density: '840.6' },
  tanks: [{ id: newId(), name: '1', tov: '5000', water: '0', t: '28.6' }],
});

export function newJob(vesselId: string, s: Settings, p: Partial<Job> = {}): Job {
  return {
    id: newId(),
    createdAt: Date.now(),
    vesselId,
    op: 'load',
    grade: '',
    berth: '',
    date: today(),
    voyage: '',
    standard: s.standard,
    mass: s.mass,
    cargo: defaultCargo(),
    ship: { initial: emptyStage(), final: emptyStage() },
    shore: [],
    blMode: 'shore',
    bl: '',
    vef: '',
    report: { ...s.report, chiefOfficer: '' },
    sentAt: null,
    ...p,
  };
}

/* ------------------------------------------------------------------ vessel layout */

/**
 * Changes the tank layout of a vessel. Tanks that stay keep their id and reference height. Tanks that
 * drop out are not destroyed while they still matter (a reference height, or gaugings in a job of this
 * vessel): they move to `removed`, so finished jobs keep their totals and growing the layout restores them.
 */
export function relayoutVessel(v: Vessel, p: Partial<Pick<Vessel, 'pairs' | 'centre' | 'slops'>>, jobs: Job[]): Vessel {
  const n = { ...v, ...p };
  const known = new Map([...(v.removed ?? []), ...v.tanks].map((d) => [tankCode(d), d]));
  const tanks: TankDefDraft[] = layoutSlots(n.pairs, n.centre, n.slops).map((slot) => {
    const code = tankCode(slot);
    const prev = known.get(code);
    known.delete(code);
    return prev ? { ...prev, ...slot } : { id: newId(), ...slot, rh: '' };
  });
  const mine = jobs.filter((j) => j.vesselId === v.id);
  const gauged = (id: string) => mine.some((j) => hasData(j.ship.initial.readings[id]) || hasData(j.ship.final.readings[id]));
  const removed = [...known.values()].filter((d) => d.rh.trim() !== '' || gauged(d.id));
  const { removed: _old, ...rest } = n;
  return removed.length ? { ...rest, tanks, removed } : { ...rest, tanks };
}

/**
 * The tanks a job works with: the vessel's layout, plus tanks since removed from it that this job gauged,
 * in plan order (bow to stern, P–C–S, slops last).
 */
export function jobTanks(job: Job, vessel: Vessel): TankDefDraft[] {
  const extra = (vessel.removed ?? []).filter((d) => hasData(job.ship.initial.readings[d.id]) || hasData(job.ship.final.readings[d.id]));
  if (extra.length === 0) return vessel.tanks;
  const side = { P: 0, C: 1, S: 2 };
  return placeSlops([...vessel.tanks, ...extra]).sort((a, b) => a.row - b.row || side[a.side] - side[b.side]);
}

/* ------------------------------------------------------------------ reading what was stored */

type Raw = Record<string, unknown>;
const isObj = (x: unknown): x is Raw => x !== null && typeof x === 'object' && !Array.isArray(x);
const obj = (x: unknown): Raw => (isObj(x) ? x : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown, fallback = ''): string =>
  typeof x === 'string' ? x : typeof x === 'number' && Number.isFinite(x) ? String(x) : fallback;
const strs = (x: unknown, min: number): string[] => {
  const a = arr(x).map((v) => str(v));
  while (a.length < min) a.push('');
  return a;
};
const oneOf = <T,>(x: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(x as T) ? (x as T) : fallback);
const present = <T,>(x: T | null): x is T => x !== null;
const uniqueById = <T extends { id: string }>(xs: T[]): T[] => [...new Map(xs.map((x) => [x.id, x])).values()];

const STANDARD_IDS: readonly Standard[] = ['api2004', 'astm1980', 'gost85'];
const MASS: readonly ('vac' | 'air')[] = ['vac', 'air'];

function normTankDef(x: unknown): TankDefDraft | null {
  const o = obj(x);
  if (typeof o.id !== 'string' || !o.id) return null;
  const row = Number(o.row);
  return {
    id: o.id,
    row: Number.isInteger(row) && row > 0 ? row : 1,
    side: oneOf<Side>(o.side, ['P', 'C', 'S'], 'P'),
    slop: o.slop === true,
    rh: str(o.rh),
  };
}

function normVessel(x: unknown): Vessel | null {
  const o = obj(x);
  if (typeof o.id !== 'string' || !o.id) return null;
  const defs = (a: unknown) => uniqueById(arr(a).map(normTankDef).filter(present));
  const tanks = placeSlops(defs(o.tanks));
  const removed = defs(o.removed).filter((d) => !tanks.some((t) => t.id === d.id));
  const pairs = Number(o.pairs);
  const v: Vessel = {
    id: o.id,
    name: str(o.name),
    imo: str(o.imo),
    pairs: Number.isInteger(pairs) && pairs >= 0 ? Math.min(pairs, 20) : Math.max(0, ...tanks.filter((d) => !d.slop).map((d) => d.row)),
    centre: typeof o.centre === 'boolean' ? o.centre : tanks.some((d) => d.side === 'C'),
    slops: typeof o.slops === 'boolean' ? o.slops : tanks.some((d) => d.slop),
    tanks,
  };
  return removed.length ? { ...v, removed } : v;
}

function normReading(x: unknown): ReadingDraft {
  const o = obj(x);
  return {
    empty: o.empty === true,
    orh: str(o.orh),
    ull: strs(o.ull, 2).slice(0, 5),
    trim: str(o.trim),
    list: str(o.list),
    tovMode: oneOf(o.tovMode, ['table', 'direct'] as const, 'table'),
    tov: str(o.tov),
    u1: str(o.u1),
    v1: str(o.v1),
    u2: str(o.u2),
    v2: str(o.v2),
    water: str(o.water),
    fw: str(o.fw),
    temps: strs(o.temps, 1),
  };
}

function normStage(x: unknown): StageDraft {
  const o = obj(x);
  return {
    draftF: str(o.draftF),
    draftA: str(o.draftA),
    listDeg: str(o.listDeg),
    listSide: oneOf(o.listSide, ['P', 'S'] as const, 'P'),
    readings: Object.fromEntries(
      Object.entries(obj(o.readings))
        .filter(([, r]) => isObj(r))
        .map(([k, r]) => [k, normReading(r)]),
    ),
  };
}

function normCargo(x: unknown, d: CargoDraft = defaultCargo()): CargoDraft {
  const o = obj(x);
  return {
    commodity: oneOf<Commodity>(o.commodity, ['product', 'crude', 'lube'], d.commodity),
    source: oneOf<DensitySource>(o.source, ['lab15', 'lab20', 'labT', 'hydro'], d.source),
    density: str(o.density, d.density),
    densT: str(o.densT, d.densT),
    hydroCal: oneOf(o.hydroCal, [15, 20] as const, d.hydroCal),
    meniscus: str(o.meniscus, d.meniscus),
  };
}

const normShoreReading = (x: unknown): ShoreReading => {
  const o = obj(x);
  return { tov: str(o.tov), water: str(o.water), t: str(o.t) };
};

function normShoreTank(x: unknown): ShoreTankDraft {
  const o = obj(x);
  return {
    id: typeof o.id === 'string' && o.id ? o.id : newId(),
    name: str(o.name),
    before: normShoreReading(o.before),
    after: normShoreReading(o.after),
  };
}

const HEX = /^(?:[0-9a-f]{2})+$/;

/** A lock that cannot be checked (half a record, edited by hand) would shut editing for good: it counts as none. */
function normLock(x: unknown): VesselLock | null {
  const o = obj(x);
  return typeof o.salt === 'string' && typeof o.hash === 'string' && HEX.test(o.salt) && HEX.test(o.hash) ? { salt: o.salt, hash: o.hash } : null;
}

function normSettings(x: unknown): Settings {
  const o = obj(x);
  const d = defaultSettings();
  const rep = obj(o.report);
  return {
    lang: oneOf<Lang>(o.lang, ['ka', 'ru', 'en'], d.lang),
    theme: oneOf<ThemePref>(o.theme, ['system', 'light', 'dark'], d.theme),
    standard: oneOf(o.standard, STANDARD_IDS, d.standard),
    mass: oneOf(o.mass, MASS, d.mass),
    report: {
      location: str(rep.location, d.report.location),
      port: str(rep.port, d.report.port),
      terminalRep: str(rep.terminalRep, d.report.terminalRep),
      surveyor: str(rep.surveyor, d.report.surveyor),
      emailTo: str(rep.emailTo, d.report.emailTo),
      sea: str(rep.sea, d.report.sea),
    },
    vesselLock: normLock(o.vesselLock),
  };
}

function normJob(x: unknown, s: Settings): Job | null {
  const o = obj(x);
  if (typeof o.id !== 'string' || !o.id || typeof o.vesselId !== 'string') return null;
  const ship = obj(o.ship);
  const rep = obj(o.report);
  return {
    id: o.id,
    createdAt: typeof o.createdAt === 'number' && Number.isFinite(o.createdAt) ? o.createdAt : Date.now(),
    vesselId: o.vesselId,
    op: oneOf<Op>(o.op, ['load', 'discharge'], 'load'),
    grade: str(o.grade),
    berth: str(o.berth),
    date: str(o.date),
    voyage: str(o.voyage),
    standard: oneOf(o.standard, STANDARD_IDS, s.standard),
    mass: oneOf(o.mass, MASS, s.mass),
    cargo: normCargo(o.cargo),
    ship: { initial: normStage(ship.initial), final: normStage(ship.final) },
    shore: arr(o.shore).map(normShoreTank),
    blMode: oneOf(o.blMode, ['shore', 'manual'] as const, 'shore'),
    bl: str(o.bl),
    vef: str(o.vef),
    report: {
      location: str(rep.location, s.report.location),
      port: str(rep.port, s.report.port),
      terminalRep: str(rep.terminalRep, s.report.terminalRep),
      surveyor: str(rep.surveyor, s.report.surveyor),
      emailTo: str(rep.emailTo, s.report.emailTo),
      sea: str(rep.sea, s.report.sea),
      chiefOfficer: str(rep.chiefOfficer),
    },
    sentAt: typeof o.sentAt === 'number' && Number.isFinite(o.sentAt) ? o.sentAt : null,
  };
}

function normCalc(x: unknown): CalcDraft {
  const d = defaultCalc();
  if (!isObj(x)) return d;
  const tanks = arr(x.tanks)
    .filter(isObj)
    .map((t, i) => ({ id: typeof t.id === 'string' && t.id ? t.id : newId(), name: str(t.name, `${i + 1}`), tov: str(t.tov), water: str(t.water), t: str(t.t) }));
  return {
    standard: oneOf(x.standard, STANDARD_IDS, d.standard),
    mass: oneOf(x.mass, MASS, d.mass),
    cargo: normCargo(x.cargo, d.cargo),
    tanks: tanks.length ? tanks : d.tanks,
  };
}

/**
 * Whatever was stored or imported, as a store the screens can rely on: every field present and of the
 * right kind, entries without an id dropped. Data written by an older version, or edited by hand in a
 * backup file, must never be able to stop the app from opening.
 */
export function normalizeStore(x: unknown): Store {
  const o = obj(x);
  const settings = normSettings(o.settings);
  return {
    v: 2,
    vessels: uniqueById(arr(o.vessels).map(normVessel).filter(present)),
    jobs: uniqueById(
      arr(o.jobs)
        .map((j) => normJob(j, settings))
        .filter(present),
    ),
    settings,
    calc: normCalc(o.calc),
  };
}

/** A backup file's text as a store; throws when it is not a CalcOil backup. */
export function parseBackup(text: string): Store {
  const o: unknown = JSON.parse(text);
  if (!isObj(o) || o.v !== 2 || !Array.isArray(o.vessels) || !Array.isArray(o.jobs)) throw new Error('format');
  return normalizeStore(o);
}

/* ------------------------------------------------------------------ load, save, migrate */

export const STORE_KEY = 'calcoil-v2';
/** Stored text that could not be read is moved here instead of being overwritten. */
export const UNREADABLE_KEY = 'calcoil-v2-unreadable';

export function loadStore(): Store {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORE_KEY);
    if (!raw) return normalizeStore(migrate());
    const parsed: unknown = JSON.parse(raw);
    if (!isObj(parsed)) throw new Error('format');
    return normalizeStore(parsed);
  } catch {
    // The app starts clean and its first save replaces the stored text: keep that text aside first.
    try {
      if (raw) localStorage.setItem(UNREADABLE_KEY, raw);
    } catch {
      /* storage unavailable */
    }
    return { v: 2, vessels: [], jobs: [], settings: defaultSettings(), calc: defaultCalc() };
  }
}

/** Stores the data and returns the text written; null when the phone refused (storage full or switched off). */
export function writeStore(s: Store): string | null {
  try {
    const text = JSON.stringify(s);
    localStorage.setItem(STORE_KEY, text);
    return text;
  } catch {
    return null;
  }
}

/** False when the phone refused to store the data. */
export const saveStore = (s: Store): boolean => writeStore(s) !== null;

/** The text in storage right now; null when there is none or storage is switched off. */
export function storedText(): string | null {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
}

/**
 * The store another window of the app has saved, from its text; null when the text is not a store,
 * and it is then left alone (this window's next save replaces it).
 */
export function storeFromText(text: string | null): Store | null {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return isObj(parsed) ? normalizeStore(parsed) : null;
  } catch {
    return null;
  }
}

export function unreadableData(): string | null {
  try {
    return localStorage.getItem(UNREADABLE_KEY);
  } catch {
    return null;
  }
}

export function dropUnreadable() {
  try {
    localStorage.removeItem(UNREADABLE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Brings over what earlier versions kept: the calculator ("calcoil-v1") and vessels/operations ("calcoil-ship-v1"). */
export function migrate(): Store {
  const settings = defaultSettings();
  const calc = defaultCalc();
  const store: Store = { v: 2, vessels: [], jobs: [], settings, calc };
  try {
    const raw1 = localStorage.getItem('calcoil-v1') ?? localStorage.getItem('dashveba-v1');
    if (raw1) {
      const o = JSON.parse(raw1);
      if (o.lang) settings.lang = o.lang;
      if (o.theme) settings.theme = o.theme;
      if (o.standard) settings.standard = calc.standard = o.standard;
      if (o.mass) calc.mass = o.mass;
      calc.cargo = {
        commodity: o.commodity ?? 'product',
        source: o.source ?? 'lab15',
        density: o.density ?? '',
        densT: o.densT ?? '20',
        hydroCal: o.hydroCal ?? 20,
        meniscus: o.meniscus ?? '0',
      };
      if (Array.isArray(o.tanks)) calc.tanks = o.tanks;
    }
    const raw2 = localStorage.getItem('calcoil-ship-v1');
    if (raw2) {
      const o = JSON.parse(raw2);
      if (o.defaults) settings.report = { ...settings.report, ...o.defaults };
      for (const v of o.vessels ?? []) {
        store.vessels.push({ id: v.id, name: v.name, imo: '', pairs: v.pairs, centre: v.centre, slops: v.slops, tanks: v.tanks });
        const op = o.ops?.[v.id];
        if (op)
          store.jobs.push(
            newJob(v.id, settings, {
              op: op.op ?? 'load',
              cargo: { ...calc.cargo },
              ship: { initial: op.initial ?? emptyStage(), final: op.final ?? emptyStage() },
              blMode: op.bl ? 'manual' : 'shore',
              bl: op.bl ?? '',
              vef: op.vef ?? '',
              grade: op.report?.grade ?? '',
              berth: op.report?.berth ?? '',
              date: op.report?.date ?? today(),
              report: { ...settings.report, chiefOfficer: op.report?.chiefOfficer ?? '', ...(op.report ?? {}) },
            }),
          );
      }
    }
  } catch {
    /* start clean */
  }
  return store;
}
