/**
 * Proof codes, made the way JOVAN makes them: worked out from the payment's own
 * reference, so the same payment always gives the same code.
 *   BZ-7K3M9QXT-4
 * The last character is a check, so a single wrong character is always caught.
 */
const ABC = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // no I, L, O or U

const check = (body: string) => ABC[[...body].reduce((n, c, i) => n + ABC.indexOf(c) * (2 * i + 3), 90) % 32]; // 90 is Z

/** reference is BL and 32 hex characters. */
export function proofCode(reference: string): string {
  let n = parseInt(reference.slice(2, 12), 16), body = "";
  for (let i = 0; i < 8; i++) { body = ABC[n % 32] + body; n = Math.floor(n / 32); }
  return `BZ-${body}-${check(body)}`;
}

export type ReadCode = { code: string; starts: string } | { error: string } | null;

/**
 * Reads whatever a person typed or pasted, including a whole bank narration.
 * starts is how the payment's reference begins. Null means the text holds no
 * proof code: it may still be a bank reference.
 */
export function readProofCode(input: string): ReadCode {
  const text = input.toUpperCase(), flat = text.replace(/[^A-Z0-9]/g, "");
  const separated = [...text.matchAll(/(?:^|[^A-Z0-9])BZ[\s\-_/.:]*([A-Z0-9]{4})[\s\-_/.:]*([A-Z0-9]{4})[\s\-_/.:]*([A-Z0-9])(?![A-Z0-9])/g)];
  const whole = /^BZ([A-Z0-9]{4})([A-Z0-9]{4})([A-Z0-9])$/.exec(flat);
  // Banks often strip every space, so also look inside a run of characters.
  const inside = [...flat.matchAll(/(?=BZ([A-Z0-9]{4})([A-Z0-9]{4})([A-Z0-9]))/g)];
  const tidy = (s: string) => s.replace(/O/g, "0").replace(/[IL]/g, "1");
  for (const m of [...(whole ? [whole] : []), ...separated, ...inside]) {
    const body = tidy(m[1] + m[2]), last = tidy(m[3]);
    if (![...body].every((c) => ABC.includes(c)) || check(body) !== last) continue;
    const n = [...body].reduce((sum, c) => sum * 32 + ABC.indexOf(c), 0);
    return { code: `BZ-${body}-${last}`, starts: `BL${n.toString(16).padStart(10, "0").toUpperCase()}` };
  }
  if (whole || separated.length) return { error: "That code has a mistyped character. Check it against the original, or paste it." };
  if (/(?:^|[^A-Z0-9])J[PBC][\s-]*[A-Z0-9]{4}[\s-]*[A-Z0-9]{4}[\s-]*[A-Z0-9](?![A-Z0-9])/.test(text)) return { error: "That is a JOVAN proof code. Check it in your JOVAN admin." };
  return null;
}
