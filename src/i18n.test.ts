import { describe, expect, it } from 'vitest';
import { fmt, groupLabel, LANGS, makeT, stdLabel, warningText } from './i18n';
import type { Group2004 } from './core/api2004';
import type { Standard, WarningCode } from './core/calc';

const groups: Group2004[] = ['crude', 'fuel', 'jet', 'transition', 'gasoline', 'lube'];
const stds: Standard[] = ['api2004', 'astm1980', 'gost85'];
const codes: WarningCode[] = [
  'range',
  'range1980',
  'transition',
  'gostRange',
  'gostExtended',
  'gostTemp',
  'gost20FromApi',
  'tempRange',
  'temp1980',
  'waterOverTov',
];

describe('i18n', () => {
  for (const { id } of LANGS) {
    it(`${id}: every label resolves`, () => {
      const t = makeT(id);
      const texts = [
        ...groups.map((g) => groupLabel(t, g)),
        ...stds.map((s) => stdLabel(t, s)),
        ...codes.map((code) => warningText(t, { code, params: { rho: '1200.0', lo: 611.16, hi: 1163.86, gamma: '0.000924', tanks: '1, 2' } })),
        t('densityField'),
        t('foot1'),
      ];
      for (const x of texts) {
        expect(x).toBeTruthy();
        expect(x).not.toMatch(/\{\w+\}|undefined/);
      }
    });
  }

  it('numbers are rounded on the decimal figure before they are shown', () => {
    expect(fmt('en', 0.69485, 4)).toBe('0.6949'); // toFixed alone gives 0.6948
    expect(fmt('ru', 1234.5675, 3)).toBe('1234,568');
    expect(fmt('en', 12592.5, 3)).toBe('12\u202f592.500');
    expect(fmt('en', -0.0000001, 3)).toBe('0.000');
  });
});
