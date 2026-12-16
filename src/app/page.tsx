import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const auth = await getSessionUser();
  redirect(auth ? "/app" : "/login");
}
