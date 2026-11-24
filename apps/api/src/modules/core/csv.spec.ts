/**
 * Unit spec generator CSV ekspor audit trail (tanpa dependency, RFC 4180).
 */
import { csvAttachmentFilename, csvCell, toCsv } from "@/modules/core/shared/csv";

describe("csv export generator (GET /v1/system/audit-trail/export)", () => {
  it("mengutip sel yang memuat koma, kutip, titik-koma, atau newline", () => {
    expect(csvCell("polos")).toBe("polos");
    expect(csvCell("ada,koma")).toBe('"ada,koma"');
    expect(csvCell('kutip"dua')).toBe('"kutip""dua"');
    expect(csvCell("baris\nbaru")).toBe('"baris\nbaru"');
    expect(csvCell("titik;koma")).toBe('"titik;koma"');
  });

  it("nilai null/undefined → sel kosong; object → JSON ter-escape", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    // JSON memuat kutip → sel dikutip + kutip digandakan (RFC 4180).
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
  });

  it("dokumen berakhir CRLF & baris konsisten", () => {
    const csv = toCsv(
      ["id", "action"],
      [
        [1, "revoke"],
        [2, "update,granted"],
      ],
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("id,action");
    expect(lines[1]).toBe("1,revoke");
    expect(lines[2]).toBe('2,"update,granted"');
    expect(lines[3]).toBe("");
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("nama attachment memuat prefix + stamp aman-header", () => {
    const cd = csvAttachmentFilename(
      "audit-trail",
      new Date("2026-10-09T04:05:06Z"),
    );
    expect(cd).toBe(
      'attachment; filename="audit-trail-2026-10-09-04-05-06.csv"',
    );
  });
});
