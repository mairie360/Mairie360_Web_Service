'use client';

import { useEffect, useRef } from 'react';
import { useToast } from '@mairie360/lib-components/primitives';

type CalendarFeedback = {
  feedback: string | null;
  dismissFeedback: () => void;
  mutationError: string | null;
  notice: string | null;
  dismissNotice: () => void;
};

/**
 * MAIR-879: action results float in the lib toasts. A success is shown for 5 s, a write error
 * stays until dismissed, and so does a notice (MAIR-1513); the page hook keeps the outcome, this bridge only announces it once.
 */
export function useCalendarToasts({ feedback, dismissFeedback, mutationError, notice, dismissNotice }: CalendarFeedback) {
  const toast = useToast();
  useEffect(() => {
    if (!feedback) return;
    toast.success(feedback);
    dismissFeedback();
  }, [feedback, dismissFeedback, toast]);

  useEffect(() => {
    if (!notice) return;
    toast.warning(notice);
    dismissNotice();
  }, [notice, dismissNotice, toast]);

  const announcedError = useRef<string | null>(null);
  useEffect(() => {
    if (mutationError && mutationError !== announcedError.current) toast.error(mutationError);
    announcedError.current = mutationError;
  }, [mutationError, toast]);
}
