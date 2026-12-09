export interface WorkspacePlanBadge {
  label: string;
  cls: string;
}

const FREE: WorkspacePlanBadge = { label: "FREE", cls: "bg-white/5 text-gray-400 border border-white/10" };
const IN_GOOD_STANDING = new Set(["ACTIVE", "TRIALING", "PAST_DUE", "PAYMENT_ACTION_REQUIRED"]);

export function planEndedWord(billingStatus?: string): string | null {
  const status = (billingStatus || "").toUpperCase();
  if (!status || IN_GOOD_STANDING.has(status)) {
    return null;
  }
  return status === "CANCELLED" || status === "CANCELED" ? "cancelled" : "expired";
}

export interface WorkspaceBilling {
  plan: string;
  status: string;
}

export function planPillText(effectivePlan: string, billing?: WorkspaceBilling | null): string {
  const effective = effectivePlan.toUpperCase();
  const ended = planEndedWord(billing?.status);
  const paid = (billing?.plan || "").toUpperCase();
  if (ended && paid && paid !== "FREE") {
    return `${paid} ${ended}`;
  }
  return effective;
}

export function workspacePlanBadge(planName: string | undefined, billingStatus?: string): WorkspacePlanBadge {
  const plan = (planName || "FREE").toUpperCase();
  if (plan === "FREE") {
    return FREE;
  }
  const status = (billingStatus || "ACTIVE").toUpperCase();
  if (!IN_GOOD_STANDING.has(status)) {
    return { label: `${plan} · ${status === "CANCELLED" || status === "CANCELED" ? "CANCELLED" : "EXPIRED"}`, cls: "bg-red-500/15 text-red-300 border border-red-500/30" };
  }
  if (plan === "ENTERPRISE") {
    return { label: "ENTERPRISE", cls: "bg-amber-500/20 text-amber-300 border border-amber-500/30" };
  }
  if (plan === "PRO") {
    return { label: "PRO", cls: "bg-purple-500/20 text-purple-300 border border-purple-500/30" };
  }
  return FREE;
}
