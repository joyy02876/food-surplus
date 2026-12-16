import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DEMO_TODAY, MEALS, addDays, fmtDate, fmtLongDate, isIsoDate, parseMeal, type MealType } from "@/lib/dates";
import { forecastService } from "@/lib/forecast";
import { loadRecipes } from "@/lib/costing";
import { listProposals } from "@/lib/proposals";
import { toProposalView } from "@/lib/proposal-view";
import type { PlanEntry, Service } from "@/lib/types";
import { fmtAed, fmtNum } from "@/lib/format";
import { Badge, Card, DemoNote, buttonClass, cx } from "@/components/ui";
import { PlanEditor, type PlanRecipe } from "@/components/plan-editor";
import { OptimizerPanel } from "@/components/optimizer-panel";
import { ProposalCard } from "@/components/proposal-card";

export const dynamic = "force-dynamic";

const DATE_OPTIONS = [0, 1, 2, 3].map((offset) => addDays(DEMO_TODAY, offset));

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hotel } = await requirePageUser();
  const db = await getDb();
  const params = await searchParams;

  const rawDate = first(params.date);
  const date = rawDate && isIsoDate(rawDate) && DATE_OPTIONS.includes(rawDate) ? rawDate : DEMO_TODAY;
  const meal: MealType = parseMeal(first(params.meal)) ?? "Breakfast";
  const dates = DATE_OPTIONS.includes(date) ? DATE_OPTIONS : [date, ...DATE_OPTIONS];

  const recipes = loadRecipes(db, hotel.id);
  const mealRecipes = [...recipes.values()]
    .filter((recipe) => recipe.meal_type === meal)
    .sort((a, b) => a.course.localeCompare(b.course) || a.name.localeCompare(b.name));

  const planRows = db
    .prepare("SELECT * FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .all(hotel.id, date, meal) as unknown as PlanEntry[];
  const planMap = new Map(planRows.map((row) => [row.recipe_id, row.portions]));

  const service = db
    .prepare("SELECT * FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .get(hotel.id, date, meal) as unknown as Service | undefined;
  const guests = service?.expected_guests ?? 100;

  const forecast = forecastService(db, hotel, date, meal, { expectedGuests: guests });
  const forecastMap = new Map(forecast.recipes.map((item) => [item.recipeId, item]));

  const planRecipes: PlanRecipe[] = mealRecipes.map((recipe) => {
    const fc = forecastMap.get(recipe.id);
    return {
      id: recipe.id,
      name: recipe.name,
      course: recipe.course,
      portions: planMap.get(recipe.id) ?? 0,
      costPerPortion: recipe.costPerPortion,
      recommended: forecast.insufficientData || !fc || fc.observations === 0 ? null : fc.recommendedProduction,
      items: recipe.items.map((item) => ({
        ingredientId: item.ingredientId,
        name: item.name,
        unit: item.unit,
        qty: item.qty,
        unitPrice: item.unitPrice,
      })),
    };
  });

  const savedPortions = planRecipes.reduce((sum, recipe) => sum + recipe.portions, 0);
  const savedServiceCost = planRecipes.reduce((sum, recipe) => sum + recipe.portions * recipe.costPerPortion, 0);
  const budgetForService = savedServiceCost > 0
    ? Math.max(50, Math.round((savedServiceCost * 0.8) / 50) * 50)
    : Math.max(50, Math.round((hotel.daily_budget * 0.25) / 50) * 50);

  const proposals = listProposals(db, hotel.id).map(toProposalView);
  const pending = proposals.filter((proposal) => proposal.status === "pending").length;

  const hrefFor = (nextDate: string, nextMeal: MealType) => `/app/planning?date=${nextDate}&meal=${nextMeal}`;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">
          {meal} · {fmtLongDate(date)}
        </p>
        <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink">
          Meal planning
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
          Build each service from this property&apos;s recipes, see the real cost and ingredient impact as you change
          portions, and test a budget with the optimizer. Saved plans change only when you save them — or approve a
          proposal.
        </p>
      </div>

      <DemoNote>
        Sample menus, recipes and prices for {hotel.name}. Forecast recommendations use the last 30 closed days, the
        weekday pattern and the property&apos;s {(hotel.buffer_pct * 100).toFixed(0)}% safety buffer.
      </DemoNote>

      <Card className="p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Saved plan</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">
              {meal} · {fmtDate(date)}
            </h2>
            <p className="mt-1 text-[11px] text-muted">
              {fmtNum(savedPortions)} portions saved · {fmtAed(savedServiceCost, 2)} at recipe cost · service for{" "}
              {fmtNum(guests)} expected guests
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {dates.map((option) => (
              <Link
                key={option}
                href={hrefFor(option, meal)}
                className={cx(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  option === date
                    ? "border-navy-800 bg-navy-900 text-paper"
                    : "border-line-strong bg-paper text-ink-soft hover:border-navy-600 hover:text-navy-700",
                )}
              >
                {option === DEMO_TODAY ? "Today" : option === addDays(DEMO_TODAY, 1) ? "Tomorrow" : fmtDate(option)}
              </Link>
            ))}
            <span className="mx-1 hidden h-5 w-px bg-line-strong sm:block" />
            {MEALS.map((option) => (
              <Link
                key={option}
                href={hrefFor(date, option)}
                className={cx(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  option === meal
                    ? "border-navy-800 bg-navy-900 text-paper"
                    : "border-line-strong bg-paper text-ink-soft hover:border-navy-600 hover:text-navy-700",
                )}
              >
                {option}
              </Link>
            ))}
          </div>
        </div>
        <div className="mt-4">
          <PlanEditor
            key={`${date}-${meal}`}
            date={date}
            mealType={meal}
            guests={guests}
            dailyBudget={hotel.daily_budget}
            recipes={planRecipes}
          />
        </div>
      </Card>

      <Card className="p-5" >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Budget-aware menu optimization</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Can this service fit a tighter budget?</h2>
          </div>
          <Badge tone="navy">Key differentiator</Badge>
        </div>
        <div className="mt-4">
          <OptimizerPanel
            key={`${date}-${meal}`}
            date={date}
            mealType={meal}
            guests={guests}
            budget={budgetForService}
            bufferPct={hotel.buffer_pct}
          />
        </div>
      </Card>

      <div id="proposals" className="scroll-mt-24 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Human approval</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Proposals &amp; decision history</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-soft">
              Production adjustments, budget optimizations and procurement lists are drafted here as proposals. Nothing
              in the saved plan or stock changes until an authorized manager explicitly approves — edits and rejections
              stay on record too.
            </p>
          </div>
          {pending > 0 ? (
            <Badge tone="amber">
              {pending} awaiting approval
            </Badge>
          ) : (
            <Badge tone="sage">No pending proposals</Badge>
          )}
        </div>

        {proposals.length === 0 ? (
          <Card className="p-6 text-center">
            <p className="text-sm font-medium text-ink">No proposals yet</p>
            <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-ink-soft">
              Run the optimizer above and choose &ldquo;Send to approval&rdquo;, draft a production adjustment from{" "}
              <Link href="/app/forecasting" className="font-semibold text-navy-700 underline underline-offset-2">Forecasting</Link>, draft a
              procurement list from{" "}
              <Link href="/app/inventory" className="font-semibold text-navy-700 underline underline-offset-2">Inventory</Link>, or ask the{" "}
              <Link href="/app/assistant" className="font-semibold text-navy-700 underline underline-offset-2">AI Assistant</Link>.
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {proposals.map((proposal) => (
              <ProposalCard key={proposal.id} proposal={proposal} />
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-paper px-5 py-4 text-xs leading-relaxed text-ink-soft">
        Looking for purchase quantities?{" "}
        <Link href="/app/inventory" className={`${buttonClass("secondary", "sm")} ml-1`}>
          Open inventory &amp; procurement
        </Link>
      </div>
    </div>
  );
}
