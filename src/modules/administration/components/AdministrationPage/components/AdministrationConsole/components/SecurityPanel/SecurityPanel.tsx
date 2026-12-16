"use client";

import { type RunAction } from '../../types';
import { TwoFactorPolicyPanel } from './components/TwoFactorPolicyPanel';
import { AgentsTwoFactorPanel } from './components/AgentsTwoFactorPanel';
import { SecurityAlertsPanel } from './components/SecurityAlertsPanel';

/**
 * « Sécurité » tab (MAIR-1383, artifact frame `administration/sécurité`): the second-factor policy of the
 * instance, the second factor of each active agent with its reset, and the security alerts of the last 30 days
 * with the sign-in journal of an agent. Only what the BFF serves: no SMS or e-mail method, no history of the policy.
 */
export function SecurityPanel({ busyAction, runAction, currentUserId }: { busyAction: string | null; runAction: RunAction; currentUserId: number | null }) {
  return (
    <div className="min-w-0 space-y-[18px]">
      <TwoFactorPolicyPanel busyAction={busyAction} runAction={runAction} />
      <AgentsTwoFactorPanel busyAction={busyAction} runAction={runAction} currentUserId={currentUserId} />
      <SecurityAlertsPanel />
    </div>
  );
}
