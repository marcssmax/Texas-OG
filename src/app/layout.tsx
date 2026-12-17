import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Texas-OG",
description: "Texas-OG customer support platform",
  manifest: "/manifest.json",
  applicationName: "Texas-OG",
  appleWebApp: {
    capable: true,
    title: "Texas-OG",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/texas-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/texas-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/texas-icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#090e19",
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}