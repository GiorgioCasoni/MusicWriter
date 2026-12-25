/** GPI-3: the report lists every simplification, with part and measure. */
import { describe, expect, it } from 'vitest';
import { IMPORT_ISSUE_CODES, measureRanges } from '../../../src/import/issues';
import it_ from '../../../src/shared/i18n/it.json';
import en from '../../../src/shared/i18n/en.json';
import { FIXTURES, imported } from './files';

describe('GPI-3: the report of the import', () => {
  it('GPI-3: every simplification of semplificazioni.gp, with part and measure', () => {
    const { issues } = imported(`${FIXTURES}/semplificazioni.gp`);
    expect(issues).toEqual([
      { code: 'tempoInsideMeasure', measures: [3] },
      { code: 'duration', part: 'Chitarra', measures: [4] },
      { code: 'measureShort', part: 'Chitarra', measures: [4] },
      { code: 'bendShape', part: 'Chitarra', measures: [3] },
      { code: 'whammy', part: 'Chitarra', measures: [1] },
      { code: 'slideInOut', part: 'Chitarra', measures: [2] },
      { code: 'harmonicKind', part: 'Chitarra', measures: [2] },
      { code: 'tapping', part: 'Chitarra', measures: [1] },
      { code: 'slapPop', part: 'Chitarra', measures: [1] },
      { code: 'trill', part: 'Chitarra', measures: [1] },
      { code: 'fingering', part: 'Chitarra', measures: [2] },
      { code: 'fade', part: 'Chitarra', measures: [3] },
      { code: 'ottava', part: 'Chitarra', measures: [3] },
      { code: 'drumSound', part: 'Batteria', measures: [1] },
    ]);
  });

  it('GPI-3: every code has a text in Italian and English', () => {
    for (const code of IMPORT_ISSUE_CODES) {
      expect(it_.import.issue[code], code).toBeTruthy();
      expect(en.import.issue[code], code).toBeTruthy();
    }
  });

  it('GPI-3: measures are written as ranges', () => {
    expect(measureRanges([1])).toBe('1');
    expect(measureRanges([1, 2, 3, 5, 9, 10])).toBe('1–3, 5, 9–10');
    expect(measureRanges([])).toBe('');
  });
});
