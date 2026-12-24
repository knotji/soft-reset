import type { Metadata, Viewport } from "next";
import "@fontsource/kodchasan/thai-600.css";
import "@fontsource/kodchasan/thai-500.css";
import "@fontsource/kodchasan/latin-600.css";
import "@fontsource/kodchasan/latin-500.css";
import { siteDescription, siteName, siteUrl } from "@/lib/site";
import "./globals.css";

const image = { url: "/preview.jpg", width: 1200, height: 630, alt: siteName };

export const viewport: Viewport = { themeColor: "#d5d0e8", viewportFit: "cover" };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteName,
  description: siteDescription,
  applicationName: siteName,
  appleWebApp: { capable: true, title: siteName, statusBarStyle: "default" },
  alternates: { canonical: "/" },
  openGraph: { title: siteName, description: siteDescription, siteName, locale: "th_TH", type: "website", images: [image] },
  twitter: { card: "summary_large_image", title: siteName, description: siteDescription, images: [image] }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
