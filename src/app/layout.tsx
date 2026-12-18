import { parseAppearanceCookie, APPEARANCE_COOKIE } from '@mairie360/lib-components/theme';
import { cookies } from 'next/headers';
import { instanceTimeZone } from '@mairie360/lib-components/shared';
import { verifiedDisplayRole } from '@/lib/verified-role';
import { InstanceProvider } from '@mairie360/lib-components/react';
import type { Metadata } from "next";
import { readFrontUrls } from "@/lib/front-urls";
import { AppFrame } from "@/components/AppFrame";
import { communeName } from "@/lib/commune";
import { loadFrameSession } from "@/lib/server-session";
import { FrontUrlsProvider } from "@/lib/front-urls-provider";
import { Geist, Geist_Mono } from "next/font/google";
import "@mairie360/lib-components/styles.css";
import "./globals.css";
import { ownSessionCookieNames } from '@/lib/session-cookie-names';
import { readFeatureFlags } from "@/lib/feature-flags";
import { FeatureFlagsProvider } from "@/components/FeatureFlagsProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// On-demand rendering is required: a page prerendered at build time would not carry the
// per-request CSP nonce, and its scripts would be blocked.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Tableau de bord | Mairie360", template: "%s | Mairie360" },
  description: "Vue d’ensemble des activités Mairie360.",
  icons: {
    icon: [
      { url: "/favicon.ico?v=8dd52d5111b8", sizes: "192x192", type: "image/x-icon" },
      { url: "/mairie360-favicon.png?v=8dd52d5111b8", sizes: "192x192", type: "image/png" },
    ],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const role = await verifiedDisplayRole(cookieStore.get(ownSessionCookieNames().access)?.value);
  const appearance = parseAppearanceCookie(cookieStore.get(APPEARANCE_COOKIE)?.value);
  const timeZone = instanceTimeZone(process.env.INSTANCE_TIMEZONE);
  const { user, modules } = await loadFrameSession();
  // MAIR-1463: the feature flags of the instance, read on the server at every request (FEATURE_FLAGS, never
  // NEXT_PUBLIC_*: the image is promoted without a rebuild) and handed to the client components.
  const featureFlags = readFeatureFlags();
  return (
    <html lang="fr" data-theme={appearance?.theme ?? "system"} data-density={appearance?.density ?? "normal"}>
      <body
        className={`${geistSans.variable} ${geistMono.variable} mairie-ui antialiased`}
      >
        <InstanceProvider role={role} timeZone={timeZone} appearance={appearance} appearanceCookieDomain={process.env.COOKIE_DOMAIN}><FeatureFlagsProvider flags={featureFlags}><FrontUrlsProvider urls={readFrontUrls()} cookieDomain={process.env.COOKIE_DOMAIN}><AppFrame user={user} commune={communeName()} modules={modules}>{children}</AppFrame></FrontUrlsProvider></FeatureFlagsProvider></InstanceProvider>
      </body>
    </html>
  );
}
