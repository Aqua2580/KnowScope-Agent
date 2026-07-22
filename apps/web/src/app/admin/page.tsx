import { AppShell } from "../../components/app-shell";
import { AdminConsole } from "../../components/admin-console";

export default function AdminPage() {
  return (
    <AppShell active="admin">
      <AdminConsole />
    </AppShell>
  );
}
