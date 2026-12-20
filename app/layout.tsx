import type { Metadata } from "next";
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

const title = "Operational Expense Triage | Brice Widger";
const description =
  "A full-stack expense import and review app with CSV ingestion, validation, rule-based flags, and PostgreSQL.";

export const metadata: Metadata = {
  metadataBase: new URL("https://ops-expense-triage.vercel.app"),
  title,
  description,
  openGraph: {
    type: "website",
    url: "https://ops-expense-triage.vercel.app",
    title,
    description,
    images: [
      {
        url: "/social-preview.png",
        width: 1200,
        height: 630,
        alt: "Operational Expense Triage dashboard with sample expense data",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/social-preview.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-neutral-950 text-neutral-100">
        {children}
      </body>
    </html>
  );
}
