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

/* B answers the first INVITE with a 302 that createUAC follows. Cancel the A leg at the given point
   and report which B-leg requests were canceled and the responses sent on the A leg. */
async function cancelALegOnRedirect({cancelAt}) {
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

  const canceled = [];
  const respond = (uacReq, status, headers = {}) => uacReq.emit('response', {
    status,
    reason: '',
    has: (h) => h in headers,
    get: (h) => headers[h],
    getParsedHeader: (h) => (h === 'Contact' ? [{uri: headers.Contact}] : undefined)
  }, () => {});

  srf._app.request = (opts, cb) => {
    const uacReq = Object.assign(new Emitter(), {
      uri: opts.uri,
      cancel: () => {
        canceled.push(opts.uri);
        // the first INVITE is answered with a 302 anyway, which crosses any CANCEL for it
        if (opts.uri !== 'sip:b@example.com') setImmediate(() => respond(uacReq, 487));
      }
    });
    cb(null, uacReq);
    if (opts.uri === 'sip:b@example.com') {
      if (cancelAt === 'before-redirect') req.emit('cancel', buildCancel());
      setImmediate(() => {
        respond(uacReq, 302, {Contact: 'sip:b@redirect.example.com'});
        if (cancelAt === 'redirect') req.emit('cancel', buildCancel());
      });
    }
    else {
      if (cancelAt === 'redirected-invite-sent') req.emit('cancel', buildCancel());
      // if nobody cancels it, the redirected B leg answers
      setImmediate(() => setImmediate(() => {
        if (!canceled.includes(opts.uri)) respond(uacReq, 480);
      }));
    }
  };

  const err = await srf.createB2BUA(req, res, 'sip:b@example.com', {followRedirects: true})
    .then(() => null, (e) => e);
  return {canceled, sent, err, updateListeners: req.listenerCount('update')};
}

describe('createB2BUA CANCEL on the A leg while following a redirect', function() {
  it('cancels the redirected INVITE when the CANCEL arrives between the 3xx and the new INVITE', async function() {
    const {canceled, sent, err} = await cancelALegOnRedirect({cancelAt: 'redirect'});

    canceled.should.eql(['sip:b@redirect.example.com']);
    sent.should.eql([487]);
    err.status.should.equal(487);
  });

  it('cancels only the redirected INVITE when the CANCEL arrives after it has been sent', async function() {
    const {canceled, sent, err, updateListeners} = await cancelALegOnRedirect({cancelAt: 'redirected-invite-sent'});

    canceled.should.eql(['sip:b@redirect.example.com']);
    sent.should.eql([487]);
    err.status.should.equal(487);
    updateListeners.should.equal(1);
  });

  it('cancels the redirected INVITE too when the 3xx crosses the CANCEL', async function() {
    const {canceled, sent, err} = await cancelALegOnRedirect({cancelAt: 'before-redirect'});

    canceled.should.eql(['sip:b@example.com', 'sip:b@redirect.example.com']);
    sent.should.eql([487]);
    err.status.should.equal(487);
  });

  it('still answers a later CANCEL with 487 when the 3xx is not followed', async function() {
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
    srf._app.request = (opts, cb) => {
      const uacReq = Object.assign(new Emitter(), {uri: opts.uri, cancel: () => {}});
      cb(null, uacReq);
      // a 302 without a Contact is a final failure for createUAC
      setImmediate(() => uacReq.emit('response', {status: 302, reason: '', has: () => false}, () => {}));
    };

    const err = await srf.createB2BUA(req, res, 'sip:b@example.com', {followRedirects: true, passFailure: false})
      .then(() => null, (e) => e);
    err.status.should.equal(302);
    req.emit('cancel', buildCancel());
    sent.should.eql([487]);
  });
});
