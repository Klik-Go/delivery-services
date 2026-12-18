import { describe, expect, it } from "vitest";
import { merchantsCsv, payoutsCsv, ridersCsv, salesCsv } from "./exports";

const NOW = new Date("2026-12-16T05:30:00Z");
const AT = new Date("2026-12-15T04:00:00Z");

describe("console CSV downloads", () => {
  it("lists sales and signed adjustments in separate peso columns", () => {
    const csv = salesCsv(
      [
        {
          kind: "order",
          id: "o1",
          reference: "TX-0001",
          orderCode: "KG-1",
          merchantName: "Brew Lab Café",
          zoneName: "Makati",
          placedAt: AT,
          totalCentavos: 50_000,
          commissionCentavos: null,
          refundedCentavos: 0,
          method: "gcash",
          status: "paid",
        },
        {
          kind: "adjustment",
          id: "a1",
          reference: "ADJ-1001",
          partyType: "rider",
          partyId: "r1",
          partyName: "Rico",
          orderCode: null,
          amountCentavos: -2_500,
          reason: "Lost bag",
          createdAt: AT,
          createdByName: "Ana",
          reversesReference: null,
          reversedByReference: "ADJ-1002",
        },
      ],
      NOW,
    );

    expect(csv.filename).toBe("klikgo-sales-2026-12-16.csv");
    const lines = csv.body.split("\r\n");
    expect(lines[1]).toContain('"Sale"');
    expect(lines[1]).toContain("500.00");
    expect(lines[2]).toContain('"Charge"');
    expect(lines[2]).toContain("-25.00");
    expect(lines[2]).toContain('"Reversed by ADJ-1002"');
  });

  it("leaves rider phone numbers out of the download", () => {
    const csv = ridersCsv(
      [
        {
          id: "r1",
          name: "Rico",
          phone: "+639171234567",
          zoneId: "z",
          zoneName: "Makati",
          vehicleType: "motorcycle",
          plateNo: "ABC 123",
          status: "active",
          isOnline: true,
          onDelivery: false,
          ratingAvg: 4.8,
          ratingCount: 10,
          deliveriesToday: 3,
          documents: "verified",
          appliedAt: AT,
        },
      ],
      NOW,
    );

    expect(csv.body).not.toContain("9171234567");
    expect(csv.body).toContain('"4.80"');
  });

  it("shows commission as a percentage and marks applications", () => {
    const csv = merchantsCsv(
      [
        {
          kind: "application",
          id: "m1",
          name: "Lutong Bahay",
          slug: null,
          category: "food",
          ownerName: null,
          phone: "+639170000001",
          email: "owner@example.com",
          address: "Poblacion, Makati",
          zoneId: null,
          zoneName: null,
          status: "pending",
          isOpen: false,
          commissionBps: null,
          ratingAvg: null,
          ratingCount: 0,
          orders30d: 0,
          strikes: 0,
          createdAt: AT,
        },
        {
          kind: "store",
          id: "m2",
          name: "Brew Lab",
          slug: "brew-lab",
          category: "food",
          ownerName: "Ben",
          phone: null,
          email: null,
          address: null,
          zoneId: "z",
          zoneName: "Makati",
          status: "active",
          isOpen: true,
          commissionBps: 1_250,
          ratingAvg: 4.5,
          ratingCount: 4,
          orders30d: 30,
          strikes: 2,
          createdAt: AT,
        },
      ],
      NOW,
    );

    expect(csv.body).toContain('"Application"');
    expect(csv.body).toContain('"12.50"');
    expect(csv.body.split("\r\n")[0]).toContain('"Missed orders (strike window)"');
  });

  it("keeps account numbers out of the payouts list", () => {
    const csv = payoutsCsv(
      [
        {
          id: "p1",
          code: "PO-ABCDEF12",
          partyType: "merchant",
          partyId: "m1",
          partyName: "Brew Lab",
          periodStart: "2026-12-07",
          periodEnd: "2026-12-13",
          earningsCentavos: 100_000,
          cashNettedCentavos: -5_000,
          amountCentavos: 95_000,
          status: "draft",
          account: {
            method: "gcash",
            accountName: "Ben",
            accountNumber: "09170000000",
            bankName: null,
          },
          reference: null,
          paidAt: null,
          failureReason: null,
        },
      ],
      NOW,
    );

    expect(csv.body).toContain("950.00");
    expect(csv.body).not.toContain("09170000000");
  });
});
