require('assert');
require('mocha');
require('should');

const Request = require('../../lib/request');

/* Run Request#proxy against a stub agent and return the destinations it was asked to proxy to. */
function proxiedDestinations(destination) {
  const req = new Request();
  req.source = 'network';
  req.stackTxnId = 'txn-1';
  let sent;
  req.agent = {
    proxy: (r, opts, cb) => {
      sent = opts.destination.slice();
      cb(['OK', 'done']);
    }
  };
  req.proxy({destination}, () => {});
  return sent;
}

describe('Request#proxy destinations', function() {
  it('prefixes a bare host[:port] with sip:', function() {
    proxiedDestinations(['192.0.2.20', '192.0.2.21:5080', '[2001:db8::1]:5060'])
      .should.eql(['sip:192.0.2.20', 'sip:192.0.2.21:5080', 'sip:[2001:db8::1]:5060']);
  });

  it('leaves sip: and tel: uris alone', function() {
    proxiedDestinations(['sip:bob@192.0.2.20', 'tel:+15551234567'])
      .should.eql(['sip:bob@192.0.2.20', 'tel:+15551234567']);
  });

  it('leaves sips: uris alone', function() {
    proxiedDestinations('sips:bob@example.com')
      .should.eql(['sips:bob@example.com']);
  });

  it('matches the scheme case-insensitively', function() {
    proxiedDestinations(['SIP:bob@192.0.2.20', 'Sips:bob@example.com', 'TEL:+15551234567'])
      .should.eql(['SIP:bob@192.0.2.20', 'Sips:bob@example.com', 'TEL:+15551234567']);
  });
});
