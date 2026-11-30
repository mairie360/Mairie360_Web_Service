import type { ComponentProps } from "react";
import { AppFrame, type AppFrameProps } from "@/components/AppFrame";
import DashboardPage from "@/modules/dashboard/components/DashboardPage";

type FramedDashboardProps = ComponentProps<typeof DashboardPage> & Partial<Pick<AppFrameProps, "user" | "commune">>;

/** The dashboard section as the root layout mounts it: inside the shared shell. */
export function FramedDashboard({ user, commune, ...props }: FramedDashboardProps) {
  return <AppFrame user={user} commune={commune}><DashboardPage {...props} /></AppFrame>;
}

export default FramedDashboard;
