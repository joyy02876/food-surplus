"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, PackageCheck, Truck, X } from "lucide-react";
import { buttonClass, cx, inputClass } from "@/components/ui";
import { sendJson } from "@/lib/client";
import type { RequestStatus } from "@/lib/types";

type Role = "manager" | "partner";

export function RequestActions({
  requestId,
  status,
  role,
}: {
  requestId: string;
  status: RequestStatus;
  role: Role;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");

  async function act(action: string, note?: string) {
    setBusy(action);
    setError(null);
    const result = await sendJson("/api/requests/status", { id: requestId, action, note });
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? "Could not update the request.");
      return;
    }
    setDeclining(false);
    router.refresh();
  }

  if (role === "manager") {
    if (status === "awaiting_approval") {
      return (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            <button
              className={buttonClass("primary", "sm")}
              disabled={busy !== null}
              onClick={() => act("approve")}
            >
              <Check size={13} /> {busy === "approve" ? "Sending…" : "Approve & send to partner"}
            </button>
            <button
              className={buttonClass("ghost", "sm")}
              disabled={busy !== null}
              onClick={() => {
                if (window.confirm("Cancel this redistribution request?")) act("cancel");
              }}
            >
              <X size={12} /> Cancel
            </button>
          </div>
          {error ? <p className="mt-2 text-[11px] text-danger">{error}</p> : null}
        </div>
      );
    }
    if (status === "awaiting_partner" || status === "collection_scheduled") {
      return (
        <div className="mt-3">
          <button
            className={buttonClass("ghost", "sm")}
            disabled={busy !== null}
            onClick={() => {
              if (window.confirm("Cancel this redistribution request?")) act("cancel");
            }}
          >
            <X size={12} /> {busy === "cancel" ? "Cancelling…" : "Cancel request"}
          </button>
          {error ? <p className="mt-2 text-[11px] text-danger">{error}</p> : null}
        </div>
      );
    }
    return null;
  }

  if (status === "awaiting_partner") {
    return (
      <div className="mt-3 space-y-2">
        {declining ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Reason for declining (optional)"
              className={cx(inputClass, "h-9 max-w-xs py-1 text-xs")}
            />
            <button
              className={buttonClass("danger", "sm")}
              disabled={busy !== null}
              onClick={() => act("decline", reason)}
            >
              {busy === "decline" ? "Declining…" : "Confirm decline"}
            </button>
            <button className={buttonClass("ghost", "sm")} onClick={() => setDeclining(false)}>
              Back
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              className={buttonClass("primary", "sm")}
              disabled={busy !== null}
              onClick={() => act("accept")}
            >
              <Truck size={13} /> {busy === "accept" ? "Accepting…" : "Accept collection"}
            </button>
            <button
              className={buttonClass("ghost", "sm")}
              disabled={busy !== null}
              onClick={() => setDeclining(true)}
            >
              <X size={12} /> Decline
            </button>
          </div>
        )}
        {error ? <p className="text-[11px] text-danger">{error}</p> : null}
      </div>
    );
  }

  if (status === "collection_scheduled") {
    return (
      <div className="mt-3">
        <button
          className={buttonClass("primary", "sm")}
          disabled={busy !== null}
          onClick={() => act("collect")}
        >
          <PackageCheck size={13} /> {busy === "collect" ? "Confirming…" : "Confirm collection"}
        </button>
        {error ? <p className="mt-2 text-[11px] text-danger">{error}</p> : null}
      </div>
    );
  }

  if (status === "collected") {
    return (
      <div className="mt-3">
        <button
          className={buttonClass("primary", "sm")}
          disabled={busy !== null}
          onClick={() => act("complete")}
        >
          <Check size={13} /> {busy === "complete" ? "Completing…" : "Mark as completed"}
        </button>
        {error ? <p className="mt-2 text-[11px] text-danger">{error}</p> : null}
      </div>
    );
  }

  return null;
}
