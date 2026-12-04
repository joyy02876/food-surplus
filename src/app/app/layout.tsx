import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { fmtLongDate } from "@/lib/format";

export const metadata: Metadata = { title: "Hotel dashboard — FoodWise" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell todayLabel={fmtLongDate("2026-12-04")}>{children}</Shell>;
}
