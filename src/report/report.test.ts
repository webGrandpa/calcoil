import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { resolveDensity } from '../core/calc';
import { evaluateStage, generateTanks } from '../core/ship';
import type { TankReading } from '../core/ship';
import { buildReport, buildReportSheet, coverageRemarks, reportFileName, reportSummary } from './ullageReport';
import type { ReportInput } from './ullageReport';
import { colName } from './xlsx';
import type { SheetSpec } from './xlsx';
import { mailtoUrl } from './share';

let i = 0;
const defs = generateTanks(2, false, true, [], () => `t${i++}`);
defs.forEach((d) => (d.rh = 18.25));
const rd = (tov: number, p: Partial<TankReading> = {}): TankReading => ({
  empty: false,
  orh: NaN,
  ullages: [2.345, 2.345],
  trimMm: 12,
  listMm: 0,
  tovMode: 'direct',
  tov,
  table: { u1: NaN, v1: NaN, u2: NaN, v2: NaN },
  waterInnage: NaN,
  fw: 0,
  temps: [25],
  ...p,
});
const dens = resolveDensity({ source: 'lab15', value: 840.6 }, 'product');
const ini = { [defs[4].id]: rd(12) };
const fin = { [defs[0].id]: rd(1000), [defs[1].id]: rd(1000), [defs[4].id]: rd(12), [defs[2].id]: { ...rd(0), empty: true } };
const inp: ReportInput = {
  meta: {
    date: '24.11.2026',
    location: 'BATUMI OIL TERMINAL',
    port: 'BATUMI, GEORGIA',
    berth: 'JETTY 2',
    grade: 'GASOIL',
    sea: 'CALM',
    terminalRep: 'G. K.',
    chiefOfficer: 'A. P.',
    surveyor: 'INTERTEK',
  },
  vessel: 'MT Test & <Co>',
  op: 'load',
  standard: 'api2004',
  dens,
  defs,
  readings: { initial: ini, final: fin },
  initial: evaluateStage(defs, ini, dens, 5, 6),
  final: evaluateStage(defs, fin, dens, 9, 9.5),
  conditions: {
    initial: { draftF: 5, draftA: 6, listDeg: 0, listSide: 'P' },
    final: { draftF: 9, draftA: 9.5, listDeg: 0, listSide: 'P' },
  },
  bl: 1675,
  vef: 1.001,
  generatedAt: new Date(2026, 10, 24, 9, 0),
};

describe('ullage report', () => {
  it('is a valid xlsx package with the report sheet', () => {
    const files = unzipSync(buildReport(inp));
    for (const p of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml'])
      expect(files[p]).toBeTruthy();
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('ULLAGE REPORT — LOADING');
    expect(sheet).toContain('MT Test &amp; &lt;Co&gt;'); // escaped
    expect(sheet).toContain('>SLOP P<');
    expect(sheet).toContain('>EMPTY<');
    expect(sheet).toContain('<mergeCell ref="A1:I1"/>');
  });

  it('summary and file name', () => {
    expect(reportSummary(inp)).toContain('Quantity loaded (API 2004)');
    expect(reportFileName('MT Kolkheti', '24.11.2026')).toBe('ULLAGE_MT_Kolkheti_24_11_2026.xlsx');
  });

  /** The number in the row of the cell holding `label` (the first one to its right). */
  const valueAt = (sh: SheetSpec, label: string) => {
    for (const row of sh.rows) {
      const ci = row.findIndex((c) => c?.v === label);
      if (ci >= 0) return row.slice(ci + 1).find((c) => typeof c?.v === 'number')?.v ?? null;
    }
    throw new Error(`no cell "${label}"`);
  };
  const texts = (sh: SheetSpec) => sh.rows.flatMap((row) => row.flatMap((c) => (typeof c?.v === 'string' ? [c.v] : [])));

  it('says which tanks were not gauged', () => {
    // `inp`: OBQ gauged in SLOP P only; final leaves 2S and SLOP S untouched.
    expect(coverageRemarks(inp)).toEqual([
      { text: 'OBQ: 5 tanks not gauged — not included in the totals: 1P, 1S, 2P, 2S, SLOP S.', strong: true },
      { text: 'Final: 2 tanks not gauged — not included in the totals: 2S, SLOP S.', strong: true },
    ]);
    const sh = buildReportSheet(inp);
    const row = sh.rows.find((r) => r[0]?.v === 'Final: 2 tanks not gauged — not included in the totals: 2S, SLOP S.');
    expect(row?.[0]?.s).toBe('bold');
    expect(reportSummary(inp)).toContain('Note. Final: 2 tanks not gauged');
    // An OBQ nobody gauged is the ordinary case and stays an ordinary remark.
    const noObq = { ...inp, readings: { ...inp.readings, initial: {} }, initial: evaluateStage(defs, {}, dens, 5, 6) };
    expect(coverageRemarks(noObq)[0]).toEqual({ text: 'OBQ not gauged — taken as nil.', strong: false });
  });

  it('discharge: ROB is the gauging after discharge, the other one is "before discharge"', () => {
    const before = { [defs[0].id]: rd(5000), [defs[1].id]: rd(5000) };
    const rob = Object.fromEntries(defs.map((d, k) => [d.id, k < 2 ? rd(10 + k) : { ...rd(0), empty: true }]));
    const dis: ReportInput = {
      ...inp,
      op: 'discharge',
      readings: { initial: before, final: rob },
      initial: evaluateStage(defs, before, dens, 9, 9.5),
      final: evaluateStage(defs, rob, dens, 5, 6),
    };
    const sh = buildReportSheet(dis);
    const gsvBefore = dis.initial.results!.api2004.totals.gsv as number;
    const gsvRob = dis.final.results!.api2004.totals.gsv as number;
    expect(valueAt(sh, 'G.S.V. @ 15°C (ROB), m³')).toBeCloseTo(gsvRob, 9);
    expect(valueAt(sh, 'G.S.V. @ 15°C before discharge, m³')).toBeCloseTo(gsvBefore, 9);
    expect(valueAt(sh, 'G.S.V. @ 15°C, m³')).toBeCloseTo(gsvBefore - gsvRob, 9);
    const all = texts(sh);
    expect(all).toContain('Before disch.');
    expect(all.some((x) => /^ROB G\.S\.V\.|incl\. ROB|OBQ/.test(x))).toBe(false);

    // Nothing gauged before discharge: no discharged quantity, and the report says why.
    const blind: ReportInput = { ...dis, readings: { initial: {}, final: rob }, initial: evaluateStage(defs, {}, dens, NaN, NaN) };
    const sh2 = buildReportSheet(blind);
    expect(valueAt(sh2, 'Gross standard weight, MT in air @ 15°C')).toBeNull();
    expect(valueAt(sh2, 'G.S.V. @ 15°C before discharge, m³')).toBeNull();
    expect(texts(sh2)).toContain('Initial (before discharge) not gauged — quantity discharged not calculated.');
    expect(reportSummary(blind)).toContain('MT in air @ 15°C: —');
  });

  it('GOST 3900-85: volumes are at 20 °C and the method line is its own', () => {
    const gost: ReportInput = { ...inp, standard: 'gost85' };
    const sh = buildReportSheet(gost);
    const all = texts(sh);
    expect(valueAt(sh, 'G.S.V. @ 20°C incl. OBQ, m³')).toBeCloseTo(gost.final.results!.gost85.totals.gsv as number, 9);
    expect(all).toContain('m³ @ 20°C');
    expect(all).toContain('Gross standard weight, MT in air');
    expect(all.some((x) => /G\.S\.V\. @ 15°C|m³ @ 15°C|MT in (air|vacuum) @ 15°C/.test(x))).toBe(false);
    const last = all.find((x) => x.startsWith('Calculated with CalcOil'))!;
    expect(last).toContain('ρt = ρ20 − γ·(t − 20)');
    expect(last).not.toContain('VCF rounded');
    expect(reportSummary(gost)).toContain('GSV @ 20°C, m³');
    // The other standards keep their wording.
    expect(texts(buildReportSheet(inp)).find((x) => x.startsWith('Calculated with CalcOil'))).toContain(
      'VCF rounded to 5 decimals (API MPMS 11.1 Add. 2) · MT in air = GSV × (ρ15 − 1.1 kg/m³)',
    );
  });

  it('column letters', () => {
    expect([0, 25, 26, 27, 701].map(colName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ']);
  });
});

describe('the letter opened for a report attached by hand', () => {
  it('carries the addressees, subject and text, and nothing else', () => {
    const url = mailtoUrl(' a@port.ge, b@port.ge ', 'Ullage report — TEST 1 — ULSD', 'Line 1\nMT in air: 2068.161 & more');
    expect(url.startsWith('mailto:a@port.ge,%20b@port.ge?')).toBe(true);
    const q = new URLSearchParams(url.slice(url.indexOf('?') + 1));
    expect(q.get('subject')).toBe('Ullage report — TEST 1 — ULSD');
    expect(q.get('body')).toBe('Line 1\nMT in air: 2068.161 & more');
    expect([...q.keys()]).toEqual(['subject', 'body']);
  });

  it('opens without an addressee when none is typed', () => {
    expect(mailtoUrl('', 'S', 'B')).toBe('mailto:?subject=S&body=B');
  });
});
