const { subtle } = globalThis.crypto;
const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await subtle.exportKey('jwk', kp.privateKey);
const raw = Buffer.from(await subtle.exportKey('raw', kp.publicKey)).toString('base64url');
console.log(JSON.stringify({ VAPID_PUBLIC: raw, VAPID_PRIVATE: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }) }));
