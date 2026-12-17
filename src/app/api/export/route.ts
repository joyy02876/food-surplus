import { getDb } from "@/lib/db";
import { buildReport, reportToCsv, type CsvReportType } from "@/lib/reports";
import { fail, withUser } from "@/lib/api";

const TYPES: CsvReportType[] = ["daily", "waste", "usage", "budget", "proposals", "agent"];

export async function GET(request: Request) {
  const url = new URL(request.url);
  const type = url.searchParams.get("type") as CsvReportType | null;
  if (!type || !TYPES.includes(type)) return fail("Export type must be one of: daily, waste, usage, budget, proposals, agent.");
  return withUser(async ({ hotel }) => {
    const db = await getDb();
    const report = buildReport(db, hotel, 30);
    const output = reportToCsv(report, type);
    if (!output) return fail("Unknown export type.");
    return new Response(`\uFEFF${output.csv}`, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${output.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }, { readOnly: true });
}
