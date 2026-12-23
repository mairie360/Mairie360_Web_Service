"use client";
import { useEffect, useRef } from "react";
import { useToast } from "@mairie360/lib-components/primitives";

export interface StatusToastProps {
  /** Receipt to announce; nothing is shown while empty. */
  message: string;
  title?: string;
  tone?: "success" | "error";
  /** `null` keeps a success until it is closed; the lib's 5 s by default. */
  duration?: number | null;
  /** Called once the toast is queued, so the caller clears its message and a later identical receipt shows again. */
  onShown: () => void;
  /** Closes the last toast this bridge opened (e.g. a refusal once the agent retries). */
  dismiss?: boolean;
}

/**
 * Bridges a state message to the lib `ToastProvider` (top right, 5 s for a success, MAIR-851): renders nothing.
 */
export const StatusToast = ({ message, title, tone = "success", duration, onShown, dismiss = false }: StatusToastProps) => {
  const toast = useToast();
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!message) return;
    if (shown.current) toast.dismiss(shown.current);
    const options = { ...(title ? { title } : {}), ...(duration !== undefined ? { duration } : {}) };
    shown.current = tone === "error" ? toast.error(message, options) : toast.success(message, options);
    onShown();
  }, [message, title, tone, duration, toast, onShown]);
  useEffect(() => {
    if (dismiss && shown.current) { toast.dismiss(shown.current); shown.current = null; }
  }, [dismiss, toast]);
  return null;
};
