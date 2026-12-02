import { matchEvalFiles, readEvalFiles } from "./eval-output-files";

const html = (name: string) => new File(["<main>Example</main>"], name);
const brief = (name: string) => new File(["Example brief"], name);

test("pairs selected briefs with exact and numbered outputs across groups without prefix collisions", async () => {
  const result = await readEvalFiles([brief("home.txt"), brief("homepage.txt"), brief("missing.txt")], [
    {label: "A", files: [html("homepage.html"), html("home_0.html")]},
    {label: "B", files: [html("home.html")]},
  ]);
  expect(result.labels).toEqual(["A", "B"]);
  expect(result.inputs).toEqual([{filename:"home.txt", brief:"Example brief", image:null, outputs:["<main>Example</main>", "<main>Example</main>"]}]);
});

test("rejects multiple samples of the same input instead of choosing one", () => {
  expect(() => matchEvalFiles([brief("sample.txt")], [
    {label:"Outputs", files:[html("sample_1.html"), html("sample_2.html")]},
  ])).toThrow("multiple HTML files");
});

test("rejects an exact filename that is also a numbered output for another reference", () => {
  expect(() => matchEvalFiles([brief("sample.txt"),brief("sample_1.txt")], [
    {label:"Outputs", files:[html("sample_1.html")]},
  ])).toThrow("matches both");
});
