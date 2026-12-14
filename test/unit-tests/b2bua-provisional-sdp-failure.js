require('assert');
require('mocha');
const should = require('should');

const Emitter = require('events');
const Srf = require('../../lib/srf');
const SipError = require('../../lib/sip_error');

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

/* a 183 with SDP on the B leg */
function buildProvisional() {
  return {
    status: 183,
    reason: 'Session Progress',
    body: 'v=0 B',
    headers: {},
    has: () => false,
    get: () => undefined,
    getHeaderName: () => undefined,
    getParsedHeader: (h) => (h === 'CSeq' ? {method: 'INVITE'} : undefined)
  };
}

describe('createB2BUA provisional response with SDP', function() {
  it('rejects the A leg and cancels the B leg when the A-leg SDP cannot be produced', async function() {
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

    let canceled = false;
    const provisional = [];
    srf.createUAC = (_opts, {cbRequest, cbProvisional}) => new Promise((resolve, reject) => {
      const uacReq = {
        cancel: () => {
          canceled = true;
          reject(new SipError(487, 'Request Terminated'));
        }
      };
      cbRequest(null, uacReq);
      // createUAC passes only the response to cbProvisional
      cbProvisional(buildProvisional());
      // if nobody cancels it, the B leg answers
      setTimeout(() => reject(new SipError(480, 'Temporarily Unavailable')), 50);
    });

    const err = await srf.createB2BUA(req, res, 'sip:b@example.com', {
      localSdpA: () => Promise.reject(new Error('no media resources'))
    }, {
      cbProvisional: (r) => provisional.push(r.status)
    }).then(() => null, (e) => e);

    canceled.should.be.true();
    sent.should.eql([500]);
    err.status.should.equal(487);
    provisional.should.eql([183]);
  });
});
