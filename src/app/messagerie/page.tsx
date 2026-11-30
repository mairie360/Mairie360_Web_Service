import { createNonce } from '@mairie360/lib-components/shared';
import MessagesClient from '@/modules/messages/components/MessagesPage';
import { loadMessagesRoute } from '@/modules/messages/lib/server-messaging-page';
import '@/modules/messages/messages.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Messagerie', description: 'Messagerie interne de la mairie.' };

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function MessagesPage({ searchParams }: PageProps) {
  const initial = await loadMessagesRoute(await searchParams);
  return <MessagesClient key={createNonce()} initial={initial} />;
}
