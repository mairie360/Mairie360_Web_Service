import SettingsPage from '@/modules/settings/components/SettingsPage';
import { loadSettingsRoute } from '@/modules/settings/lib/server-settings';
import '@/modules/settings/settings.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Paramètres', description: 'Profil, sécurité et préférences de l’agent.' };

export default async function SettingsRoute() {
  const route = await loadSettingsRoute();
  // Each document render owns a fresh client lifetime; foreground reads stay inside it and preserve pending drafts.
  return <SettingsPage key={route.key} initialData={route.initialData} commune={route.commune} />;
}
