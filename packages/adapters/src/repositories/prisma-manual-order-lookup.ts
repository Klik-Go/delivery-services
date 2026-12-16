import type { IManualOrderLookup, ManualOrderAddress, ManualOrderCustomer } from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";
import { PrismaUserRoleRepository } from "./prisma-user-role-repository";

/**
 * Who a phone order is for: the active account with that number, its roles (checkout checks the
 * customer role) and its saved addresses with their map pins.
 */
export class PrismaManualOrderLookup implements IManualOrderLookup {
  private readonly roles: PrismaUserRoleRepository;

  constructor(private readonly prisma: PrismaClient) {
    this.roles = new PrismaUserRoleRepository(prisma);
  }

  async byPhone(phone: string): Promise<ManualOrderCustomer | null> {
    const profile = await this.prisma.profiles.findFirst({
      where: { phone, status: "active" },
      select: { id: true, full_name: true, phone: true, email: true },
    });
    if (!profile) return null;
    const [roles, addresses] = await Promise.all([
      this.roles.rolesFor(profile.id),
      this.prisma.$queryRaw<
        {
          id: string;
          label: string;
          street: string | null;
          landmark: string | null;
          barangay: string | null;
          city: string | null;
          notes: string | null;
          contact_phone: string | null;
          lat: number;
          lng: number;
        }[]
      >`
        select id, label, street, landmark, barangay, city, notes, contact_phone,
               extensions.st_y(location::extensions.geometry) as lat,
               extensions.st_x(location::extensions.geometry) as lng
          from public.addresses
         where user_id = ${profile.id}::uuid
         order by is_default desc, created_at desc
         limit 20`,
    ]);
    return {
      // Customers sign in with a phone code only, so their sessions are always aal1.
      user: { id: profile.id, phone: profile.phone, email: profile.email, roles, aal: "aal1" },
      name: profile.full_name,
      addresses: addresses.map((row): ManualOrderAddress => ({
        id: row.id,
        label: row.label,
        street: row.street,
        landmark: row.landmark,
        barangay: row.barangay,
        city: row.city,
        notes: row.notes,
        contactPhone: row.contact_phone,
        lat: Number(row.lat),
        lng: Number(row.lng),
      })),
    };
  }

  async storeZone(merchantId: string): Promise<string | null> {
    const store = await this.prisma.merchants.findUnique({
      where: { id: merchantId },
      select: { zone_id: true },
    });
    return store?.zone_id ?? null;
  }
}
