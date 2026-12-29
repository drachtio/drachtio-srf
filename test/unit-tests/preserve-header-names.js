const assert = require('assert');
const {execFileSync} = require('child_process');
const path = require('path');

const parserPath = path.resolve(__dirname, '../../lib/sip-parser/parser');

/* the setting is read when the parser loads, so each case runs in its own process */
const headerNames = (value, names) => {
  const env = {...process.env};
  if (value === undefined) delete env.DRACHTIO_PRESERVE_HEADER_NAMES;
  else env.DRACHTIO_PRESERVE_HEADER_NAMES = value;
  return JSON.parse(execFileSync(process.execPath, ['-e',
    `const {getHeaderName} = require(${JSON.stringify(parserPath)});
     console.log(JSON.stringify(${JSON.stringify(names)}.map(getHeaderName)));`
  ], {env}).toString());
};

describe('DRACHTIO_PRESERVE_HEADER_NAMES', function() {
  const names = ['Session-Expires', 'Allow', 'Call-ID', 'X-Custom', 'P-Charge-Info', 'Diversion', 'i'];

  it('normalises header names when it is not set', function() {
    assert.deepStrictEqual(headerNames(undefined, names),
      ['session-expires', 'allow', 'call-id', 'X-Custom', 'P-Charge-Info', 'Diversion', 'call-id']);
  });

  it('leaves the listed header names as they are, ignoring spaces around the commas', function() {
    assert.deepStrictEqual(headerNames('Session-Expires , Allow', names),
      ['Session-Expires', 'Allow', 'call-id', 'X-Custom', 'P-Charge-Info', 'Diversion', 'call-id']);
  });

  it('treats an empty value as not set', function() {
    assert.deepStrictEqual(headerNames('', ['Allow', '']), ['allow', '']);
  });
});
