const assert = require('assert');
const {once} = require('events');
const net = require('net');
const {setTimeout: delay} = require('timers/promises');
const Srf = require('../../lib/srf');
const WireProtocol = require('../../lib/wire-protocol');

describe('disconnect during reconnect', function() {
  let server;
  let wp;
  let connections;
  let opts;

  beforeEach(async function() {
    connections = 0;
    server = net.createServer((socket) => {
      connections++;
      socket.resume();
      socket.end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    opts = {host: '127.0.0.1', port: server.address().port, reconnect: {retryMaxDelay: 50}};
  });

  afterEach(async function() {
    if (wp) {
      wp.closing = true;
      clearTimeout(wp.reconnectVars.retryTimer);
      wp.socket.destroy();
    }
    await new Promise((resolve) => server.close(resolve));
    wp = null;
  });

  it('cancels the pending retry without a socket', async function() {
    wp = new WireProtocol({});
    const reconnecting = once(wp, 'reconnecting');
    wp.connect(opts);
    await reconnecting;

    assert.ok(wp.reconnectVars.retryTimer);
    wp.disconnect();
    assert.strictEqual(wp.reconnectVars.retryTimer, null);
    await delay(100);
    assert.strictEqual(connections, 1);
  });

  it('cancels the retry from a reconnecting listener', async function() {
    wp = new WireProtocol({});
    wp.once('reconnecting', () => wp.disconnect());
    const reconnecting = once(wp, 'reconnecting');
    wp.connect(opts);
    await reconnecting;

    assert.strictEqual(wp.reconnectVars.retryTimer, null);
  });

  it('allows srf.disconnect() after a dropped connection', async function() {
    const srf = new Srf();
    const closed = once(srf, 'close');
    srf.connect(opts);
    wp = srf.app.client.wp;
    await closed;

    srf.disconnect();
    await delay(100);
    assert.strictEqual(connections, 1);
  });

  it('closes a socket that is still connecting', async function() {
    const held = net.createServer((socket) => socket.resume());
    held.listen(0, '127.0.0.1');
    await once(held, 'listening');
    const accepted = once(held, 'connection');

    const srf = new Srf();
    srf.on('error', assert.fail);
    srf.connect({host: '127.0.0.1', port: held.address().port});
    wp = srf.app.client.wp;
    srf.disconnect();

    const [socket] = await accepted;
    await once(socket, 'close');
    await new Promise((resolve) => held.close(resolve));
    assert.strictEqual(wp.socket.destroyed, true);
    assert.strictEqual(wp.reconnectVars.retryTimer, null);
  });
});
