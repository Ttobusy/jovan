import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { proofCode, readProofCode } from "@/lib/proof-code";

const ref = () => "BL" + randomUUID().replace(/-/g, "").toUpperCase();

describe("proof codes", () => {
  it("read back to the payment they came from", () => {
    for (let i = 0; i < 500; i++) {
      const r = ref(), back = readProofCode(proofCode(r));
      expect(back).toEqual({ code: proofCode(r), starts: r.slice(0, 12) });
    }
  });
  it("survive bad typing and whole bank narrations", () => {
    const code = proofCode("BLA1B2C3D4E5F64A7B8C9D0E1F2A3B4C5D");
    expect(code).toMatch(/^BZ-[0-9A-Z]{8}-[0-9A-Z]$/);
    for (const typed of [code.toLowerCase(), code.replace(/-/g, ""), code.replace(/-/g, " "), ` ${code} `, code.replace(/0/g, "O").replace(/1/g, "l"), `TRF/BIZLEDGER ${code} FROM ADA`, `NIP${code.replace(/-/g, "")}/OPAY`])
      expect(readProofCode(typed), typed).toMatchObject({ code });
  });
  it("catch any single wrong character", () => {
    const code = proofCode("BLA1B2C3D4E5F64A7B8C9D0E1F2A3B4C5D");
    for (let i = 3; i < code.length; i++) for (const c of "0123456789ABCDEFGHJKMNPQRSTVWXYZ") {
      if (code[i] === "-" || code[i] === c) continue;
      expect(readProofCode(code.slice(0, i) + c + code.slice(i + 1))).toHaveProperty("error");
    }
  });
  it("leave bank references alone, and point JOVAN codes to JOVAN", () => {
    for (const x of ["100004251219", "", "hello", "NIP/000013/ADA"]) expect(readProofCode(x)).toBeNull();
    expect(readProofCode("JP-7K3M9QXT-4")).toEqual({ error: expect.stringMatching(/JOVAN/) });
  });
});
