import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./canvas.css";

export const metadata: Metadata = {
  title: "Eyrie Canvas — visual review on any page",
  description:
    "Paste a link, capture the page, share one link. Your client clicks a section and leaves feedback right where it belongs.",
};

export const viewport: Viewport = {
  themeColor: "#f6f6f3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
