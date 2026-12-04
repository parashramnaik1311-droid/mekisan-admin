import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/adminAuth";
import AdminShell from "@/components/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/login");
  }

  return <AdminShell adminEmail={session.email} authMode={session.authMode} />;
}
