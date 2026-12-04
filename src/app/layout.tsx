import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Me-Kisan OS • Admin Control Center",
  description:
    "Secured operations, KYC verification, refunds, payouts, anti-fraud & billing control center for Me-Kisan OS.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
