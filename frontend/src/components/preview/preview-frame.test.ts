import { connectPreview } from './preview-frame';

function preview(hosted: boolean) {
  const stage = { postMessage: jest.fn() };
  const host = { length: 0, 0: stage, postMessage: jest.fn() };
  const frame = { contentWindow: host } as unknown as HTMLIFrameElement;
  const receive = jest.fn();
  const url = hosted ? '/__nimi/sandbox/frame' : undefined;
  const connection = connectPreview(frame, url, 'inspect()', receive);
  const send = (source: unknown, type: string, origin = 'null') =>
    window.dispatchEvent(Object.assign(new Event('message'), { source, data: { type }, origin }));
  return { frame, host, stage, receive, send, connection };
}

beforeEach(() => { Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() }); });
afterEach(() => { Reflect.deleteProperty(globalThis, 'window'); });

test('waits for the official frame and only accepts messages from its opaque preview', () => {
  const { frame, host, stage, receive, send, connection } = preview(true);
  connection.update('<h1>First edit</h1>');
  connection.update('<!doctype html><h1>Latest edit</h1>');
  connection.post({ type: 'selection-mode' });
  expect(stage.postMessage).not.toHaveBeenCalled();
  expect(frame.srcdoc).toBeUndefined();
  send({}, 'nimi:sandbox-ready');
  send(host, 'nimi:sandbox-ready', 'https://another.invalid');
  expect(host.postMessage).not.toHaveBeenCalled();
  host.length = 1;
  send(host, 'nimi:sandbox-ready');
  expect(host.postMessage).toHaveBeenCalledWith({
    type: 'nimi:sandbox-render',
    html: '<!doctype html><script data-nested>inspect()</script><h1>Latest edit</h1>',
  }, '*');
  send(host, 'selected-element');
  send({}, 'selected-element');
  send(stage, 'selected-element', 'https://another.invalid');
  expect(receive).not.toHaveBeenCalled();
  connection.post({ type: 'selection-mode' });
  expect(stage.postMessage).toHaveBeenCalledWith({ type: 'selection-mode' }, '*');
  send(stage, 'selected-element');
  expect(receive).toHaveBeenCalledTimes(1);
  connection.dispose();
  send(stage, 'selected-element');
  expect(receive).toHaveBeenCalledTimes(1);
});

test('desktop uses the opaque direct preview without a hosted sandbox', () => {
  const { frame, host, stage, receive, send, connection } = preview(false);
  connection.update('<button>Reserve a seat</button>');
  expect(frame.srcdoc).toBe('<script>inspect()</script><button>Reserve a seat</button>');
  send(stage, 'prototype-screenshot');
  expect(receive).not.toHaveBeenCalled();
  send(host, 'prototype-screenshot');
  expect(receive).toHaveBeenCalledTimes(1);
  connection.dispose();
});
