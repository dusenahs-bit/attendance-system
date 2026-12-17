export const dynamic = 'force-dynamic'
import type { Metadata } from 'next'
import { Noto_Sans_KR } from 'next/font/google'
import './globals.css'

const font = Noto_Sans_KR({
  subsets: ['latin'],
  preload: false,
  weight: ['400', '500', '700', '900'],
  display: 'swap',
  variable: '--font-sans',
})

export const metadata: Metadata = {
  title: '파마리서치 출결',
  description: '파마리서치 행사 참가자 출결 관리 시스템',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={font.variable}>
      <body className="bg-gray-50 min-h-screen font-sans">{children}</body>
    </html>
  )
}
