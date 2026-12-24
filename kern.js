// Ondertekenen met een passkey en het openen van een verzegeld wachtwoord.
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
export const naarB64 = b => btoa(Array.from(new Uint8Array(b), c => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const vanB64 = s => { if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('onleesbaar'); return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); };
export const naarHekje = o => naarB64(enc.encode(JSON.stringify(o)));
export const vanHekje = s => JSON.parse(dec.decode(vanB64(s)));
export const RP = location.hostname;
export const GELDIG = 3600e3;
const VOOR = enc.encode('btechnics-iot-opdracht-v1\0');
const plak = (...d) => { const u = new Uint8Array(d.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of d) { u.set(x, i); i += x.length; } return u; };
const sha = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

// ---- bewaren van de sleutel waarmee enkel dit toestel het wachtwoord opent ----
const db = () => new Promise((ok, nok) => { const r = indexedDB.open('btechnics-bevestigen', 1); r.onupgradeneeded = () => r.result.createObjectStore('sleutels'); r.onsuccess = () => ok(r.result); r.onerror = () => nok(r.error); });
async function winkel(modus, doe) {
  const d = await db();
  try { return await new Promise((ok, nok) => { const t = d.transaction('sleutels', modus); const r = doe(t.objectStore('sleutels')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => nok(t.error); }); } finally { d.close(); }
}
export async function ruimOp() {
  const oud = Date.now() - 86400e3;
  await winkel('readwrite', s => { const c = s.openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return; if (k.value.sinds < oud) k.delete(); k.continue(); }; });
}

// Alles klaarzetten voor de klik: Safari wil dat de passkey meteen na de klik gevraagd wordt.
export async function bereidVoor(opdracht, metWachtwoord) {
  const nu = Date.now(), o = { ...opdracht, issued_at: nu, expires_at: nu + GELDIG };
  let paar;
  if (metWachtwoord) {
    paar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    o.antwoordsleutel = naarB64(await crypto.subtle.exportKey('raw', paar.publicKey));
  }
  const payload = enc.encode(JSON.stringify(o));
  return { o, payload, paar, vraag: await sha(plak(VOOR, payload)) };
}
export async function teken(k) {
  const a = await navigator.credentials.get({ publicKey: { rpId: RP, challenge: k.vraag, userVerification: 'required', timeout: 120000 } });
  if (k.paar) await winkel('readwrite', s => s.put({ sleutel: k.paar.privateKey, sinds: Date.now() }, k.o.id));
  const r = a.response;
  return { v: 1, key: naarB64(a.rawId), payload: naarB64(k.payload), client: naarB64(r.clientDataJSON), auth: naarB64(r.authenticatorData), sig: naarB64(r.signature) };
}
export async function maakSleutel(naam) {
  const c = await navigator.credentials.create({ publicKey: {
    rp: { id: RP, name: 'Btechnics bevestigen' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: naam, displayName: naam },
    challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
  if (c.response.getPublicKeyAlgorithm() !== -7) throw new Error('Deze sleutel is van een soort die we niet gebruiken.');
  return { id: naarB64(c.rawId), publiek: naarB64(c.response.getPublicKey()) };
}
// Zelfde controles als straks in de installatie. Hier enkel om de test na te rekenen.
export async function controleer(e, publiek) {
  const sleutel = await crypto.subtle.importKey('spki', vanB64(publiek), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const client = vanB64(e.client), auth = vanB64(e.auth), cd = JSON.parse(dec.decode(client));
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, sleutel, derNaarRauw(vanB64(e.sig)), plak(auth, await sha(client)))) return false;
  return cd.type === 'webauthn.get' && cd.origin === location.origin && !cd.crossOrigin && !('topOrigin' in cd)
    && cd.challenge === naarB64(await sha(plak(VOOR, vanB64(e.payload)))) && (auth[32] & 5) === 5
    && naarB64(auth.slice(0, 32)) === naarB64(await sha(enc.encode(RP)));
}
function derNaarRauw(d) {
  let i = 2; const uit = new Uint8Array(64);
  for (const plaats of [32, 64]) { const n = d[i + 1]; let g = d.slice(i + 2, i + 2 + n); while (g.length > 32) g = g.slice(1); uit.set(g, plaats - g.length); i += 2 + n; }
  return uit;
}
async function gedeeld(eigen, ander, id, gebruik) {
  const pub = await crypto.subtle.importKey('raw', ander, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ruw = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, eigen, 256), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(id), info: enc.encode('btechnics-iot-wachtwoord-v1') }, ruw, { name: 'AES-GCM', length: 256 }, false, [gebruik]);
}
export async function verzegel(tekst, antwoordsleutel, id) { // doet straks de installatie, hier enkel voor de test
  const paar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']), iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await gedeeld(paar.privateKey, vanB64(antwoordsleutel), id, 'encrypt');
  return { v: 1, epk: naarB64(await crypto.subtle.exportKey('raw', paar.publicKey)), iv: naarB64(iv), ct: naarB64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, k, enc.encode(tekst))) };
}
export async function open(id, z) {
  const b = await winkel('readonly', s => s.get(id));
  if (!b || b.sinds < Date.now() - 86400e3) throw new Error('niet op dit toestel');
  const k = await gedeeld(b.sleutel, vanB64(z.epk), id, 'decrypt');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: vanB64(z.iv), additionalData: enc.encode(id) }, k, vanB64(z.ct)));
}
