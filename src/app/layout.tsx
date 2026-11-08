import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SportPredict AI — Analyse sportive",
  description:
    "Espace privé d'analyse statistique et de probabilités sportives.",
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
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
