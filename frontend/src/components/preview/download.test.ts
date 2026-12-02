import { unzipSync, strFromU8 } from 'fflate';
import { projectZip } from './download';

test('export includes source and each inline image once, without fetching linked resources', () => {
  const src = 'data:image/png;base64,AAEC';
  const entries = unzipSync(projectZip(`<img src="${src}"><style>a{background:url('${src}')}</style><img src="https://example.org/image.png">`));
  expect(Object.keys(entries).sort()).toEqual(['assets/image-1.png', 'index.html']);
  expect([...entries['assets/image-1.png']]).toEqual([0, 1, 2]);
  expect(strFromU8(entries['index.html'])).toBe('<img src="assets/image-1.png"><style>a{background:url(\'assets/image-1.png\')}</style><img src="https://example.org/image.png">');
});
