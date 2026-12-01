require('assert');
require('mocha');
require('should');

const Dialog = require('../../lib/dialog');

function header(values) {
  return {
    get: (h) => values[h.toLowerCase()],
    has: (h) => h.toLowerCase() in values
  };
}

/* A uac INVITE dialog built from stubs that provide just what the constructor reads. */
function buildUacDialog() {
  const req = {
    method: 'INVITE',
    uri: 'sip:bob@192.0.2.20',
    body: 'v=0',
    ...header({contact: '<sip:local@192.0.2.10>'}),
    getParsedHeader: (h) => 'from' === h ?
      {params: {tag: 'local-tag'}} : [{uri: 'sip:local@192.0.2.10'}]
  };
  const res = {
    agent: {},
    stackDialogId: 'dialog-1',
    body: 'v=0',
    ...header({'call-id': 'call-1'}),
    getParsedHeader: (h) => 'to' === h ?
      {params: {tag: 'remote-tag'}} : [{uri: 'sip:bob@192.0.2.30'}]
  };
  return new Dialog({}, 'uac', {req, res});
}

describe('Dialog uris', function() {
  it('uses the Contact we sent as the local uri of a uac dialog', function() {
    const dialog = buildUacDialog();
    dialog.local.uri.should.equal('sip:local@192.0.2.10');
    dialog.remote.uri.should.equal('sip:bob@192.0.2.30');
  });
});
