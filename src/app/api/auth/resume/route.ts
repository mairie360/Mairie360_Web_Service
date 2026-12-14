import { createSessionResumeHandler } from '@mairie360/lib-components/next';
import { sessionResume } from '@/lib/session-owner';

export const GET = createSessionResumeHandler(sessionResume);
