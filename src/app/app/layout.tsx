import { requirePageUser } from "@/lib/auth";
import { DEMO_TODAY, fmtLongDate } from "@/lib/dates";
import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, hotel } = await requirePageUser();
  return (
    <AppShell
      hotel={{ name: hotel.name, city: hotel.city, rooms: hotel.rooms, scenarioTitle: hotel.scenario_title }}
      user={{ name: user.name, role: user.role, email: user.email }}
      todayLabel={`Demo date · ${fmtLongDate(DEMO_TODAY)}`}
    >
      {children}
    </AppShell>
  );
}
