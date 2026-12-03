import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";

import { Toaster } from "@/components/ui/sonner";
import { env } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "CardNight — Card night, minus the math",
    template: "%s · CardNight",
  },
  description:
    "Track card night balances, rotate dealers, and settle debts with the fewest possible transfers.",
  applicationName: "CardNight",
  metadataBase: new URL(env.siteUrl),
};

export const viewport: Viewport = {
  themeColor: "#090a0c",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster />
        <Analytics />
      </body>
    </html>
  );
}
