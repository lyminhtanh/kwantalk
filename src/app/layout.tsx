import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppChrome } from "./app-chrome";
import { LessonsProvider } from "./providers";

export const metadata: Metadata = {
  title: "KwanTalk — Nghe và nói, nhẹ như mây",
  description: "Nghe, nhớ và luyện tiếng Anh với bài học của riêng bạn.",
  applicationName: "KwanTalk",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "KwanTalk", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F6F5" },
    { media: "(prefers-color-scheme: dark)", color: "#111312" },
  ],
};

/** Self-hosted at build time; exposed as a CSS variable for the brand font stack. */
const inter = Inter({ subsets: ["latin", "vietnamese"], variable: "--font-inter", display: "swap" });

// Runs before first paint so the saved theme never flashes. Keep in sync with theme.ts and the palettes in brand.ts.
const themeInit = `(function(){try{var p=localStorage.getItem('kwankii.theme')||'system';var d=p==='contrast'?'contrast':(p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))?'dark':'light';document.documentElement.dataset.theme=d;var c=d==='dark'?'#111312':d==='contrast'?'#FFFFFF':'#F6F6F5';document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c);});}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        {process.env.WEB_MCP_TOKEN ? <meta httpEquiv="origin-trial" content={process.env.WEB_MCP_TOKEN} /> : null}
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
