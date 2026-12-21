import { strFromU8, unzipSync } from 'fflate';
import { BUILT_IN_EXAMPLE } from './example-project';
import { projectZip } from '../components/preview/download';

describe('built-in example workspace', () => {
  test('provides a valid PNG reference screenshot and self-contained exportable HTML', () => {
    expect(BUILT_IN_EXAMPLE.screenshotDataUrl).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
    expect(BUILT_IN_EXAMPLE.html).toMatch(/^<!doctype html>/i);
    expect(BUILT_IN_EXAMPLE.html).toContain('Reserve a seat');

    const entries = unzipSync(projectZip(BUILT_IN_EXAMPLE.html));
    expect(Object.keys(entries)).toEqual(['index.html']);
    const exportedHtml = strFromU8(entries['index.html']);
    expect(exportedHtml).toBe(BUILT_IN_EXAMPLE.html);
    expect(exportedHtml).not.toContain('s2c-asset://');
  });
});
