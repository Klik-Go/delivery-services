import { redirect } from "next/navigation";

/** Partner applications now live in the Merchants list, on its "Pending review" tab. */
export default function AdminMerchantsPage(): never {
  redirect("/admin/stores?tab=pending");
}
