const crypto = require("crypto");

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buffer) {
    let bits = 0;
    let value = 0;
    let output = "";
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) {
        output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return output;
}

function base32Decode(str) {
    const clean = String(str || "").toUpperCase().replace(/=+$/, "").replace(/[^A-Z2-7]/g, "");
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const ch of clean) {
        const idx = BASE32_ALPHABET.indexOf(ch);
        if (idx === -1) continue;
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 0xff);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
}

function generateTotpSecret(numBytes = 20) {
    return base32Encode(crypto.randomBytes(numBytes));
}

function generateTotpCode(secret, timeMs = Date.now(), stepSec = 30, digits = 6) {
    const key = base32Decode(secret);
    if (!key.length) return "";
    const counter = Math.floor(timeMs / 1000 / stepSec);
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac("sha1", key).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
    return String(binary % 10 ** digits).padStart(digits, "0");
}

function verifyTotpCode(secret, code, { windowSteps = 1, timeMs = Date.now(), stepSec = 30 } = {}) {
    const cleanCode = String(code || "").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleanCode) || !secret) return false;
    const provided = Buffer.from(cleanCode, "utf8");
    for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
        const expected = generateTotpCode(secret, timeMs + offset * stepSec * 1000, stepSec, 6);
        const expectedBuf = Buffer.from(expected, "utf8");
        if (expectedBuf.length === provided.length && crypto.timingSafeEqual(expectedBuf, provided)) {
            return true;
        }
    }
    return false;
}

function buildOtpAuthUri({ issuer = "Zuvo", accountName, secret }) {
    const label = encodeURIComponent(`${issuer}:${accountName || "user"}`);
    const params = new URLSearchParams({
        secret,
        issuer,
        algorithm: "SHA1",
        digits: "6",
        period: "30",
    });
    return `otpauth://totp/${label}?${params.toString()}`;
}

module.exports = {
    base32Encode,
    base32Decode,
    generateTotpSecret,
    generateTotpCode,
    verifyTotpCode,
    buildOtpAuthUri,
};
