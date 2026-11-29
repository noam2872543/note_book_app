import type { Metadata, Viewport } from "next";
import "./globals.css";
import { MVToaster } from "@/components/app/MVToaster";

export const metadata: Metadata = {
  title: "MV — מחברות דיגיטליות",
  description:
    "MV (Modern Vellum) — מחברות דיגיטליות בתחושת נייר ודיו אמיתית: כתיבה חלקה, סימון מרקר חכם, ארגון בתיקיות ותגיות, עבודה אופליין וסנכרון אוטומטי.",
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231E3A2F'/%3E%3Cpath d='M8 10c2.7-1.3 5.3-1.3 8 0v12c-2.7-1.3-5.3-1.3-8 0V10z' fill='%23F6F3EC'/%3E%3Cpath d='M24 10c-2.7-1.3-5.3-1.3-8 0v12c2.7-1.3 5.3-1.3 8 0V10z' fill='%23E6EFEA'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('mv-theme');if(t!=='dark'&&t!=='light'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.setAttribute('data-theme',t);document.documentElement.classList.toggle('dark',t==='dark');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="font-sans antialiased bg-background text-foreground h-full overflow-hidden">
        {children}
        <MVToaster />
      </body>
    </html>
  );
}
