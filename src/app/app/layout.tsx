import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { fmtLongDate } from "@/lib/format";
import { todayISO } from "@/lib/clock";

export const metadata: Metadata = { title: "Hotel dashboard — FoodWise" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell todayLabel={fmtLongDate(todayISO())}>{children}</Shell>;
}
