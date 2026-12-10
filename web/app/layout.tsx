import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Courtflow | Courtroom docket",
  description: "A case-flow workspace for court staff.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN">
      {/* Browser extensions such as Grammarly can add body attributes before hydration. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
