import {randomBytes, scrypt, timingSafeEqual, pbkdf2} from 'node:crypto';
import {promisify} from 'node:util';
const deriveScrypt = promisify(scrypt);
const derivePbkdf2 = promisify(pbkdf2);

export function token() { return randomBytes(32).toString('hex'); }
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveScrypt(password, salt, 64, {N:32768,r:8,p:1,maxmem:128*1024*1024});
  return `scrypt:32768:8:1$${salt}$${key.toString('hex')}`;
}
// Read existing Werkzeug hashes so migrated accounts keep their current passwords.
export async function verifyPassword(hash, password) {
  try {
    const [method, salt, expected] = String(hash).split('$');
    if (!salt || !/^[a-f0-9]+$/i.test(expected || '')) return false;
    const parts = method.split(':');
    let actual;
    if (parts[0] === 'scrypt') {
      const [N,r,p] = parts.slice(1).map(Number);
      if (![16384,32768,65536].includes(N) || r !== 8 || ![1,2].includes(p)) return false;
      actual = await deriveScrypt(password, salt, expected.length/2, {N,r,p,maxmem:256*1024*1024});
    } else if (parts[0] === 'pbkdf2' && ['sha256','sha512'].includes(parts[1])) {
      const iterations = Number(parts[2]);
      if (!Number.isInteger(iterations) || iterations < 1 || iterations > 2000000) return false;
      actual = await derivePbkdf2(password, salt, iterations, expected.length/2, parts[1]);
    } else return false;
    return safeEqual(actual.toString('hex'), expected);
  } catch { return false; }
}
