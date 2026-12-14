'use strict';

/**
 * Minimal self-signed X.509 certificate generator using only Node's crypto.
 * Produces an RSA-2048 / SHA-256 v3 certificate with a subjectAltName for the
 * Homey IP address, so the ekey control unit can connect with
 * "TlsAllowSelfSigned" or "TlsPinnedCertificate".
 */

const crypto = require('crypto');

/* ---------------- tiny DER encoder ---------------- */

function len(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function tlv(tag, content) {
  return Buffer.concat([Buffer.from([tag]), len(content.length), content]);
}

const seq = (...items) => tlv(0x30, Buffer.concat(items));
const set = (...items) => tlv(0x31, Buffer.concat(items));
const nul = () => Buffer.from([0x05, 0x00]);
const utf8 = s => tlv(0x0c, Buffer.from(s, 'utf8'));
const octet = b => tlv(0x04, b);
const bitString = b => tlv(0x03, Buffer.concat([Buffer.from([0x00]), b]));
const explicit = (n, content) => tlv(0xa0 + n, content);
const bool = v => Buffer.from([0x01, 0x01, v ? 0xff : 0x00]);

function integer(buf) {
  let b = Buffer.from(buf);
  while (b.length > 1 && b[0] === 0x00 && (b[1] & 0x80) === 0) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0x00]), b]);
  return tlv(0x02, b);
}

function oid(str) {
  const parts = str.split('.').map(Number);
  const out = [40 * parts[0] + parts[1]];
  for (const p of parts.slice(2)) {
    const stack = [p & 0x7f];
    let v = p >> 7;
    while (v > 0) {
      stack.unshift(0x80 | (v & 0x7f));
      v >>= 7;
    }
    out.push(...stack);
  }
  return tlv(0x06, Buffer.from(out));
}

function time(date) {
  const pad = n => String(n).padStart(2, '0');
  const y = date.getUTCFullYear();
  const body = `${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  if (y >= 1950 && y < 2050) return tlv(0x17, Buffer.from(`${String(y).slice(2)}${body}`)); // UTCTime
  return tlv(0x18, Buffer.from(`${y}${body}`)); // GeneralizedTime
}

function ipBytes(ip) {
  const parts = String(ip).split('.').map(Number);
  if (parts.length !== 4 || parts.some(p => !Number.isInteger(p) || p < 0 || p > 255)) return null;
  return Buffer.from(parts);
}

/* ---------------- certificate ---------------- */

const OID_SHA256_RSA = '1.2.840.113549.1.1.11';
const OID_CN = '2.5.4.3';
const OID_O = '2.5.4.10';
const OID_SAN = '2.5.29.17';
const OID_BASIC_CONSTRAINTS = '2.5.29.19';
const OID_KEY_USAGE = '2.5.29.15';
const OID_EXT_KEY_USAGE = '2.5.29.37';
const OID_SERVER_AUTH = '1.3.6.1.5.5.7.3.1';

/**
 * @param {object} opts
 * @param {string} [opts.commonName]
 * @param {string[]} [opts.ips]   IPv4 addresses for subjectAltName
 * @param {string[]} [opts.dnsNames]
 * @param {number} [opts.years]
 * @returns {{ key: string, cert: string, fingerprint256: string, validTo: string }}
 */
function generateSelfSignedCert({
  commonName = 'Homey ekey bionyx', ips = [], dnsNames = [], years = 20,
} = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });

  const name = seq(
    set(seq(oid(OID_O), utf8('Homey'))),
    set(seq(oid(OID_CN), utf8(commonName))),
  );

  const notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  const notAfter = new Date(notBefore);
  notAfter.setUTCFullYear(notAfter.getUTCFullYear() + years);

  const altNames = [];
  for (const dns of dnsNames) altNames.push(tlv(0x82, Buffer.from(dns, 'ascii')));
  for (const ip of ips) {
    const b = ipBytes(ip);
    if (b) altNames.push(tlv(0x87, b));
  }

  const extensions = [
    seq(oid(OID_BASIC_CONSTRAINTS), bool(true), octet(seq())), // CA:FALSE, critical
    // digitalSignature + keyEncipherment
    seq(oid(OID_KEY_USAGE), bool(true), octet(tlv(0x03, Buffer.from([0x05, 0xa0])))),
    seq(oid(OID_EXT_KEY_USAGE), octet(seq(oid(OID_SERVER_AUTH)))),
  ];
  if (altNames.length) extensions.push(seq(oid(OID_SAN), octet(seq(...altNames))));

  const sigAlg = seq(oid(OID_SHA256_RSA), nul());
  const serial = crypto.randomBytes(16);
  serial[0] &= 0x7f;

  const tbs = seq(
    explicit(0, integer(Buffer.from([0x02]))), // v3
    integer(serial),
    sigAlg,
    name,
    seq(time(notBefore), time(notAfter)),
    name,
    spki,
    explicit(3, seq(...extensions)),
  );

  const signature = crypto.sign('sha256', tbs, privateKey);
  const der = seq(tbs, sigAlg, bitString(signature));

  const b64 = der.toString('base64').match(/.{1,64}/g).join('\n');
  const cert = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
  const x509 = new crypto.X509Certificate(cert);

  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert,
    fingerprint256: x509.fingerprint256,
    validTo: notAfter.toISOString(),
  };
}

module.exports = { generateSelfSignedCert };
