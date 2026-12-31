// Proof codes. One short code per order, bundle request or store commission
// account, worked out from the record's own ID, so nothing extra is stored and
// the same record always gives the same code.
//   JP-7K3M9QXT-4   order payment
//   JB-7K3M9QXT-4   bundle payment
//   JC-7K3M9QXT-4   a store's commission payments
// The last character is a check: a single wrong character is always caught.
// Shared by the browser and the API.
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U
export const KINDS = { order: 'JP', bundle: 'JB', commission: 'JC' };
const KIND_OF = { JP: 'order', JB: 'bundle', JC: 'commission' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function check(prefix, body) {
  let sum = prefix.charCodeAt(1);
  for (let i = 0; i < body.length; i++) sum += ABC.indexOf(body[i]) * (2 * i + 3);
  return ABC[sum % 32];
}

export function proofCode(kind, id) {
  const prefix = KINDS[kind];
  if (!prefix || !UUID.test(String(id || ''))) return '';
  let n = BigInt('0x' + id.replace(/-/g, '').slice(0, 10));
  let body = '';
  for (let i = 0; i < 8; i++) { body = ABC[Number(n % 32n)] + body; n /= 32n; }
  return `${prefix}-${body}-${check(prefix, body)}`;
}

const range = (hex) => {
  const lo = hex.padEnd(32, '0'), hi = hex.padEnd(32, 'f');
  const uuid = (h) => [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  return { from: uuid(lo), to: uuid(hi) };
};

/**
 * Reads whatever a person typed or pasted, including a whole bank narration.
 * Returns { kind, code, from, to } where from/to bound the record's ID,
 * { error: 'typo' } when the check character does not match, or null when the
 * text holds no proof code (it may still be an order number or reference).
 */
export function readProofCode(input) {
  const text = String(input || '').toUpperCase();
  const flat = text.replace(/[^A-Z0-9]/g, '');
  // Older bundle codes: JB- and eight hex characters, no check character.
  const old = /^JB([0-9A-F]{8})$/.exec(flat);
  if (old) return { kind: 'bundle', code: `JB-${old[1]}`, ...range(old[1].toLowerCase()) };

  let typo = false;
  const separated = [...text.matchAll(/(?:^|[^A-Z0-9])(J[PBC])[\s\-_/.:]*([A-Z0-9]{4})[\s\-_/.:]*([A-Z0-9]{4})[\s\-_/.:]*([A-Z0-9])(?![A-Z0-9])/g)];
  const whole = /^(J[PBC])([A-Z0-9]{4})([A-Z0-9]{4})([A-Z0-9])$/.exec(flat);
  // Banks often strip every space, so also look inside a run of characters.
  const inside = [...flat.matchAll(/(?=(J[PBC])([A-Z0-9]{4})([A-Z0-9]{4})([A-Z0-9]))/g)];
  for (const m of [whole, ...separated, ...inside].filter(Boolean)) {
    const body = (m[2] + m[3]).replace(/O/g, '0').replace(/[IL]/g, '1');
    const last = m[4].replace(/O/g, '0').replace(/[IL]/g, '1');
    const clean = [...body].every((c) => ABC.includes(c));
    if (!clean || check(m[1], body) !== last) { if (m === whole || separated.includes(m)) typo = true; continue; }
    let n = 0n;
    for (const c of body) n = n * 32n + BigInt(ABC.indexOf(c));
    return { kind: KIND_OF[m[1]], code: `${m[1]}-${body}-${last}`, ...range(n.toString(16).padStart(10, '0')) };
  }
  return typo ? { error: 'typo' } : null;
}

export const TYPO_MESSAGE = 'That code has a mistyped character. Check it against the original, or paste it.';

/** Compare two bank references the way a person would: ignoring case, spaces and dashes. */
export const sameReference = (a, b) => {
  const flat = (x) => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return flat(a).length > 3 && flat(a) === flat(b);
};
