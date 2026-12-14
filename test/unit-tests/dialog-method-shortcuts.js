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

/* A uac INVITE dialog whose agent records the requests it is asked to send. */
function buildUacDialog(sent) {
  const agent = {
    request: (opts, callback) => {
      sent.push(opts);
      const req = {
        get: () => undefined,
        on: (evt, fn) => {
          if ('response' === evt) setImmediate(() => fn({status: 200}, () => {}));
        }
      };
      setImmediate(() => callback(null, req));
    }
  };
  const req = {
    method: 'INVITE',
    body: 'v=0',
    ...header({contact: '<sip:local@192.0.2.10>'}),
    getParsedHeader: (h) => 'from' === h ?
      {params: {tag: 'local-tag'}} : [{uri: 'sip:local@192.0.2.10'}]
  };
  const res = {
    agent,
    stackDialogId: 'dialog-1',
    body: 'v=0',
    ...header({'call-id': 'call-1'}),
    getParsedHeader: (h) => 'to' === h ?
      {params: {tag: 'remote-tag'}} : [{uri: 'sip:bob@192.0.2.30'}]
  };
  return new Dialog({removeDialog: () => {}}, 'uac', {req, res});
}

describe('Dialog method shortcuts', function() {
  it('sends an INFO through Dialog#info', async function() {
    const sent = [];
    const dialog = buildUacDialog(sent);
    const res = await dialog.info({headers: {'Content-Type': 'application/dtmf-relay'}, body: 'Signal=1'});
    res.status.should.equal(200);
    sent.should.have.length(1);
    sent[0].method.should.equal('INFO');
    sent[0].stackDialogId.should.equal('dialog-1');
    sent[0].body.should.equal('Signal=1');
  });

  it('sends a REFER through Dialog#refer with a callback', function(done) {
    const sent = [];
    const dialog = buildUacDialog(sent);
    const ret = dialog.refer({headers: {'Refer-To': '<sip:carol@192.0.2.40>'}}, (err, res) => {
      if (err) return done(err);
      res.status.should.equal(200);
      sent[0].method.should.equal('REFER');
      sent[0].headers['Refer-To'].should.equal('<sip:carol@192.0.2.40>');
      done();
    });
    ret.should.equal(dialog);
  });

  it('works when called without options', async function() {
    const sent = [];
    const dialog = buildUacDialog(sent);
    await dialog.options();
    sent[0].method.should.equal('OPTIONS');
  });
});
