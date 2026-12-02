import { applyForegroundMask } from "./background-mask";

test("uses model matte coverage on the existing alpha channel without changing original subject color", () => {
  const input = new Uint8ClampedArray([25, 60, 133, 255, 10, 105, 200, 240, 88, 44, 0, 110]);
  const matte = new Uint8ClampedArray([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255]);
  applyForegroundMask(input, matte);
  expect([...input]).toEqual([25, 60, 133, 0, 10, 105, 200, 120, 88, 44, 0, 110]);
});

test.each([
  [0, 0, 0, 255, 0, 0, 0, 255],
  [255, 255, 255, 255, 0, 180, 249, 255],
])("rejects an unusable model mask before changing any pixel", (...pixels) => {
  const input = new Uint8ClampedArray([20, 30, 40, 255, 10, 20, 30, 255]);
  const original = input.slice();
  expect(() => applyForegroundMask(input, new Uint8ClampedArray(pixels))).toThrow(/usable/);
  expect(input).toEqual(original);
});
