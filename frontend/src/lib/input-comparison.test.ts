import { compareInputs } from './input-comparison';

test('finds the nested difference after an equal prefix across the two input forms',()=>{
  const result=compareInputs('{"input":[{"role":"user","content":"hello"},{"content":[{"text":"first"}]}]}','[{"content":"hello","role":"user"},{"content":[{"text":"second"}]}]');
  expect(result.common_prefix_items).toBe(1);expect(result.difference).toMatchObject({path:'input[1].content[0].text',left_value:'first',right_value:'second'});
});
test('distinguishes a missing block from JSON null',()=>{expect(compareInputs('[null]','[]').difference?.right_summary).toContain('<missing>');});
test('rejects non-request documents instead of treating them as empty requests',()=>{expect(()=>compareInputs('{}','[]')).toThrow('Invalid left payload');});
