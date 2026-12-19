import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Oil & Gas CFO Analyst",
  description: "Upload oil and gas financial statements: validation, unit economics, scenarios and an AI analyst that cites every number.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
