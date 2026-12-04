export async function sendJson(
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await response.json().catch(() => null)) as
      | { error?: string }
      | null;
    if (!response.ok) {
      return { ok: false, error: data?.error ?? "Something went wrong. Try again." };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Network error. Check the demo server." };
  }
}
