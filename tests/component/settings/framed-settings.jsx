import { beforeEach } from "vitest";
import { AppFrame } from "@/components/AppFrame";
import SettingsPage from "@/modules/settings/components/SettingsPage";
import { resetNavigation } from "@tests/component/next-navigation";

// The settings section as the root layout mounts it: inside the one shared shell, on `/parametres`.
beforeEach(() => resetNavigation("/parametres"));

export default function FramedSettings({ user, ...props }) {
  return <AppFrame user={user}><SettingsPage {...props} /></AppFrame>;
}
