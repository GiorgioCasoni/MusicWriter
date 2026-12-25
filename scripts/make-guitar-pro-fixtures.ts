/**
 * Writes the Guitar Pro test files free of rights to tests/fixtures/guitar-pro/, from the
 * alphaTex sources of src/import/guitar-pro/fixtures.ts. Run by hand: `node scripts/make-guitar-pro-fixtures.ts`.
 */
import { writeFileSync } from 'node:fs';
import { COMPLETE_TEX, gpFromAlphaTex, gpxFromGp, SIMPLIFICATIONS_TEX } from '../src/import/guitar-pro/fixtures.ts';

const folder = new URL('../tests/fixtures/guitar-pro/', import.meta.url);
const complete = gpFromAlphaTex(COMPLETE_TEX);
writeFileSync(new URL('prova-completa.gp', folder), complete);
writeFileSync(new URL('prova-completa.gpx', folder), await gpxFromGp(complete));
writeFileSync(new URL('semplificazioni.gp', folder), gpFromAlphaTex(SIMPLIFICATIONS_TEX));
console.log('Written to', folder.pathname);
