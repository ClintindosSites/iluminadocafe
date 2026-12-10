import type { ReactNode } from "react";

import AdminHeader from "@/components/admin/AdminHeader";
import AdminSidebar from "@/components/admin/AdminSidebar";
import { NewOrderAlertProvider } from "@/components/admin/NewOrderAlert";
import { requireAdmin } from "@/lib/admin-auth";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireAdmin();

  return (
    <div className="min-h-screen bg-[#f7f7fa] text-gray-900">
      <NewOrderAlertProvider>
        <div className="flex min-h-screen min-w-0 flex-col lg:flex-row">
          <AdminSidebar />

          <div className="flex w-full min-w-0 flex-1 flex-col">
            <AdminHeader />

            <main className="w-full min-w-0 flex-1 p-3 sm:p-5 md:p-6 xl:p-8">
              <div className="mx-auto w-full min-w-0 max-w-[1400px]">
                {children}
              </div>
            </main>
          </div>
        </div>
      </NewOrderAlertProvider>
    </div>
  );
}
