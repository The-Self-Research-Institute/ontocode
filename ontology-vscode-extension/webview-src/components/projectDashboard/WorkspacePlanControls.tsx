import React from "react";
import { Crown, Shield, Sparkles, Zap } from "lucide-react";
import { isDesktop } from "../../utils/desktop";
import type { SubscriptionInfo } from "../../utils/projectDashboardTypes";
import { planPillText, type WorkspaceBilling } from "../../utils/workspacePlanBadge";

interface WorkspacePlanControlsProps {
  subscription: SubscriptionInfo;
  billing?: WorkspaceBilling | null;
  isWorkspaceOwner: boolean;
  onShowPlanDetails: () => void;
  onOpenSubscriptionPlans?: () => void;
}

const WorkspacePlanControls: React.FC<WorkspacePlanControlsProps> = ({
  subscription,
  billing,
  isWorkspaceOwner,
  onShowPlanDetails,
  onOpenSubscriptionPlans,
}) => {
  const planText = planPillText(subscription.plan, billing);
  const endedNote = planText !== subscription.plan.toUpperCase() ? " - Free limits apply until it is renewed" : "";
  return (
  <>
    {!isDesktop() && (isWorkspaceOwner ? (
      <button
        onClick={onShowPlanDetails}
        className={`h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg transition-all hover:shadow-lg cursor-pointer ${subscription.isEnterprise
            ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:from-amber-600 hover:to-orange-600"
            : subscription.isPro
              ? "bg-gradient-to-r from-purple-500 to-blue-500 text-white hover:from-purple-600 hover:to-blue-600"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        title={`Workspace Plan: ${planText}${endedNote} - Click for current plan details`}
      >
        {subscription.isEnterprise ? (
          <Crown size={14} />
        ) : subscription.isPro ? (
          <Zap size={14} />
        ) : (
          <Sparkles size={14} />
        )}
        {planText}
      </button>
    ) : (
      <span
        className="h-7 shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 text-[11px] font-semibold rounded-full border border-slate-600/70 bg-slate-800/70 text-slate-300"
        title={`Workspace Plan: ${planText}${endedNote}`}
      >
        <Shield size={12} className="text-slate-400" />
        Plan: {planText}
      </span>
    ))}
    {!isDesktop() && isWorkspaceOwner && onOpenSubscriptionPlans && !subscription.isEnterprise && (
      <button
        onClick={onOpenSubscriptionPlans}
        className="h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg transition-all hover:shadow-lg bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:from-emerald-600 hover:to-teal-600"
        title="Upgrade your account plan"
      >
        <Crown size={14} />
        Upgrade Plan
      </button>
    )}
  </>
  );
};

export default WorkspacePlanControls;
