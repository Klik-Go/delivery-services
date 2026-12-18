import { redirect } from "next/navigation";

/** The old Staff page became Users (invites, roles and access in one place). */
export default function AdminStaffPage(): never {
  redirect("/admin/users");
}
