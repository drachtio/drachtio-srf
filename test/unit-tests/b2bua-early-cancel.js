require('assert');
require('mocha');
const should = require('should');

const Emitter = require('events');
const Srf = require('../../lib/srf');
const SipError = require('../../lib/sip_error');

/* A-leg INVITE; a CANCEL for it is delivered as a 'cancel' event */
function buildReq() {
  return Object.assign(new Emitter(), {
    method: 'INVITE',
    body: 'v=0',
    headers: {},
    callingNumber: '+15551111',
    callingName: 'caller',
    calledNumber: '+15552222',
    get: () => undefined,
    getHeaderName: (h) => h
  });
}

function buildCancel() {
  return {
    method: 'CANCEL',
    has: (h) => h === 'Reason',
    get: (h) => (h === 'Reason' ? 'SIP;cause=487' : undefined)
  };
}

/* Cancel the A leg before or after the B-leg INVITE has been sent, and report the CANCEL sent
   on the B leg, the responses sent on the A leg and how createB2BUA settled. */
async function cancelALeg({beforeInviteSent}) {
  const srf = new Srf();
  const req = buildReq();
  const sent = [];
  const res = {
    finalResponseSent: false,
    send(status) {
      sent.push(status);
      if (status >= 200) this.finalResponseSent = true;
    }
  };

  let cancelOpts;
  srf.createUAC = (_opts, {cbRequest}) => new Promise((resolve, reject) => {
    const uacReq = {
      cancel: (opts) => {
        cancelOpts = opts;
        reject(new SipError(487, 'Request Terminated'));
      }
    };
    if (beforeInviteSent) req.emit('cancel', buildCancel());
    cbRequest(null, uacReq);
    if (!beforeInviteSent) req.emit('cancel', buildCancel());
    // if nobody cancels it, the B leg answers
    setImmediate(() => reject(new SipError(480, 'Temporarily Unavailable')));
  });

  const err = await srf.createB2BUA(req, res, 'sip:b@example.com').then(() => null, (e) => e);
  return {cancelOpts, sent, err};
}

describe('createB2BUA CANCEL on the A leg', function() {
  it('cancels the B leg when the CANCEL arrives before the B-leg INVITE has been sent', async function() {
    // the A leg is canceled while the B-leg INVITE is still on its way to the drachtio server
    const {cancelOpts, sent, err} = await cancelALeg({beforeInviteSent: true});

    should.exist(cancelOpts, 'B leg was not canceled');
    cancelOpts.headers.should.eql({Reason: 'SIP;cause=487'});
    sent.should.eql([487]);
    err.status.should.equal(487);
  });

  it('cancels the B leg when the CANCEL arrives after the B-leg INVITE has been sent', async function() {
    const {cancelOpts, sent, err} = await cancelALeg({beforeInviteSent: false});

    should.exist(cancelOpts, 'B leg was not canceled');
    cancelOpts.headers.should.eql({Reason: 'SIP;cause=487'});
    sent.should.eql([487]);
    err.status.should.equal(487);
  });
});
