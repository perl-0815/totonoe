import type { Metadata, Viewport } from 'next';
import './globals.css';
const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const title = 'ととのえ — 文字起こしを、読みやすい文章に。';
const description = '文字起こしを貼る、整える、印刷する。意味やニュアンスを大切にした整文と、読み返しやすいA4資料づくり。';
export const metadata: Metadata = {
  metadataBase: new URL(origin), title, description,
  applicationName: 'ととのえ',
  icons: { icon: '/favicon.svg', apple: '/apple-touch-icon.png' },
  openGraph: { title, description, type: 'website', locale: 'ja_JP', siteName: 'ととのえ', images: [{ url: '/og.png', width: 1200, height: 630, alt: 'ととのえ — 文字起こしを、読みやすい文章に。' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/og.png'] },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f8f7f4' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ja"><body>{children}</body></html>;
}
