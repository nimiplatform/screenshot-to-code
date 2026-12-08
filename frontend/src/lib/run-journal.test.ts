import { RunJournal } from './run-journal';

test('records inspected user input and reported usage, never private reasoning continuity', () => {
  const journal = new RunJournal(crypto.randomUUID(), 0, 'Sketch', 'html_css', 'create');
  const start = journal.beginModel(1, [
    { role: 'user', content: [{ type: 'text', text: 'Build a pencil case' }] },
    { role: 'assistant', content: [], turnItems: [{ type: 'output', output: { type: 'reasoning-continuity', carrier: { kind: 'private-test', version: 1, payload: new Uint8Array([98, 99, 100]) } } }] },
  ], []);
  journal.endModel(1, start, 'Done', 'Summary', { promptTokens: 9, completionTokens: 2 });
  const result = journal.finish('completed', null, '<main>Pencils</main>');
  const request = JSON.stringify(result.events[0].request);
  expect(request).toContain('Build a pencil case');
  expect(request).not.toContain('private-test');
  expect(request).not.toContain('payload');
  expect(result.run).toMatchObject({ input_tokens: 9, output_tokens: 2, total_tokens: null, total_cost_usd: null });
});
