import { expect, test } from '@playwright/test';
import { launchApp } from '../support/app';

// Text widths differ by a few tenths of a millimetre between the font rasterisers of the systems, and the
// descriptions were approved on Windows: in CI they are compared on Windows only (tests § 6.2).
test.skip(!!process.env['CI'] && process.platform !== 'win32', 'goldens approved on Windows');

/**
 * The page fonts are the bundled ones, not a system fallback.
 * The text description (advance widths) is the same on every platform. Image goldens are compared only
 * where they were approved (tests § 6.2).
 */
test('Bravura and Academico are loaded from the app', async () => {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    const description = await page.evaluate(() => {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('id', 'golden-fonts');
      svg.setAttribute('width', '600');
      svg.setAttribute('height', '160');
      svg.setAttribute('viewBox', '0 0 600 160');
      svg.style.background = '#ffffff';
      const sample = (
        x: number,
        y: number,
        family: string,
        size: number,
        weight: string,
        text: string,
      ): SVGTextElement => {
        const node = document.createElementNS(NS, 'text');
        node.setAttribute('x', String(x));
        node.setAttribute('y', String(y));
        node.setAttribute('font-family', family);
        node.setAttribute('font-size', String(size));
        node.setAttribute('font-weight', weight);
        node.textContent = text;
        svg.append(node);
        return node;
      };
      // G clef, C clef, F clef, quarter note, sharp, flat (SMuFL code points).
      const music = sample(10, 80, 'Bravura', 40, 'normal', '     ');
      const text = sample(10, 120, 'Academico', 20, 'normal', 'Andante · àèéìòù — Fa♯ Si♭');
      const bold = sample(10, 150, 'Academico', 20, 'bold', 'Strofa 1 / Ritornello');
      document.body.append(svg);
      const round = (value: number) => Math.round(value * 10) / 10;
      return {
        loadedFaces: [...document.fonts]
          .filter((face) => face.status === 'loaded')
          .map((face) => `${face.family} ${face.weight}`)
          .sort(),
        bravuraWidth: round(music.getComputedTextLength()),
        academicoWidth: round(text.getComputedTextLength()),
        academicoBoldWidth: round(bold.getComputedTextLength()),
      };
    });

    expect(description.loadedFaces).toEqual(['Academico bold', 'Academico normal', 'Bravura normal']);
    expect(`${JSON.stringify(description, null, 2)}\n`).toMatchSnapshot('fonts.json');
  } finally {
    await close();
  }
});
