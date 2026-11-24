import { PkCipher, PkCipherError, pkCipher, pkCipherSecret } from "./pk-cipher";

describe("PkCipher", () => {
  const cipher = new PkCipher("rahasia-dev");

  it("roundtrip id → token → id", () => {
    for (const id of [1, 7, 42, 999_999, Number.MAX_SAFE_INTEGER - 1]) {
      expect(cipher.decryptId(cipher.encryptId(id))).toBe(id);
    }
  });

  it("token berbeda setiap pemanggilan untuk id yang sama", () => {
    const a = cipher.encryptId(123);
    const b = cipher.encryptId(123);
    expect(a).not.toBe(b);
    expect(cipher.decryptId(a)).toBe(cipher.decryptId(b));
  });

  it("token tidak memuat angka polos", () => {
    const token = cipher.encryptId(123456);
    expect(token).not.toContain("123456");
    expect(/^[A-Za-z0-9_-]+$/.test(token)).toBe(true);
  });

  it("token yang dimanipulasi ditolak", () => {
    const token = cipher.encryptId(123);
    const raw = Buffer.from(token, "base64url");
    raw[raw.length - 1] ^= 0xff;
    expect(() => cipher.decryptId(raw.toString("base64url"))).toThrow(PkCipherError);
  });

  it("kunci berbeda tidak bisa membuka token", () => {
    const other = new PkCipher("kunci-lain");
    expect(other.tryDecryptId(cipher.encryptId(5))).toBeNull();
  });

  it("tryDecryptId mengembalikan null untuk sampah", () => {
    expect(cipher.tryDecryptId("bukan-token")).toBeNull();
    expect(cipher.tryDecryptId("")).toBeNull();
  });

  it("menolak input tidak wajar", () => {
    expect(() => cipher.encryptId(0)).toThrow(PkCipherError);
    expect(() => cipher.encryptId(-3)).toThrow(PkCipherError);
  });

  it("pkCipher memakai PK_CIPHER_SECRET lalu fallback JWT_ACCESS_SECRET", () => {
    const prev = process.env;
    process.env = { ...prev };
    delete process.env.PK_CIPHER_SECRET;
    delete process.env.JWT_ACCESS_SECRET;
    expect(() => pkCipherSecret()).toThrow(/tidak diset/);
    process.env.JWT_ACCESS_SECRET = "jwt";
    expect(pkCipherSecret()).toBe("jwt");
    process.env.PK_CIPHER_SECRET = "khusus";
    expect(pkCipherSecret()).toBe("khusus");
    expect(pkCipher().decryptId(pkCipher().encryptId(9))).toBe(9);
    process.env = prev;
  });
});
