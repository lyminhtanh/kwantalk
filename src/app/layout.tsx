import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppChrome } from "./app-chrome";
import { LessonsProvider } from "./providers";

export const metadata: Metadata = {
  title: "Kwankii — Học tiếng Anh bằng nghe",
  description: "Nghe, nhớ và luyện tiếng Anh với bài học của riêng bạn.",
  applicationName: "Kwankii",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Kwankii", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf6" },
    { media: "(prefers-color-scheme: dark)", color: "#111111" },
  ],
};

/** Self-hosted at build time; consumed as a CSS variable by the import page only. */
const inter = Inter({ subsets: ["latin", "vietnamese"], variable: "--font-inter", display: "swap" });

// Runs before first paint so the saved theme never flashes. Keep in sync with theme.ts.
const themeInit = `(function(){try{var p=localStorage.getItem('kwankii.theme')||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';var c=d?'#111111':'#fbfaf6';document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c);});}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className={inter.variable}>
        <LessonsProvider>
          <AppChrome>{children}</AppChrome>
        </LessonsProvider>
      </body>
    </html>
  );
}
