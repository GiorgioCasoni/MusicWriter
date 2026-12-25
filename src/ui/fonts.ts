import academicoBoldUrl from '@vexflow-fonts/academico/academico-bold.woff2?url';
import academicoUrl from '@vexflow-fonts/academico/academico.woff2?url';
import bravuraUrl from '@vexflow-fonts/bravura/bravura.woff2?url';

/** Music and text fonts of the printed page. Bundled with the app: nothing is downloaded (GEN-2). */
const FACES = [
  { family: 'Bravura', url: bravuraUrl, weight: 'normal' },
  { family: 'Academico', url: academicoUrl, weight: 'normal' },
  { family: 'Academico', url: academicoBoldUrl, weight: 'bold' },
] as const;

/** A face of that family and weight is already registered: in the main window `vexflow/bravura` adds the same files. */
const registered = (family: string, weight: string): FontFace | undefined =>
  [...document.fonts].find((face) => face.family.replace(/["']/g, '') === family && face.weight === weight);

export async function loadPageFonts(): Promise<void> {
  await Promise.all(
    FACES.map(async ({ family, url, weight }) => {
      const existing = registered(family, weight === 'bold' ? '700' : '400') ?? registered(family, weight);
      if (existing) {
        await existing.load();
        return;
      }
      const face = new FontFace(family, `url(${url})`, { weight, display: 'block' });
      document.fonts.add(await face.load());
    }),
  );
}

export interface EmbeddableFont {
  family: string;
  weight: 'normal' | 'bold';
  dataUrl: string;
}

let embedded: Promise<EmbeddableFont[]> | undefined;

/** The page fonts as `data:` URLs, for images that must stand alone (engine § 5.7). Read once. */
export function embeddablePageFonts(): Promise<EmbeddableFont[]> {
  embedded ??= Promise.all(
    FACES.map(async ({ family, url, weight }) => {
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { family, weight, dataUrl: `data:font/woff2;base64,${btoa(binary)}` };
    }),
  );
  return embedded;
}
