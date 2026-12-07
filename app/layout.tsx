import type { Metadata } from 'next'
import '@fontsource/geist/400.css'
import '@fontsource/geist/500.css'
import '@fontsource/geist/600.css'
import '@fontsource/geist/700.css'
import '@fontsource/geist-mono/400.css'
import '@fontsource/geist-mono/500.css'
import '@fontsource/geist-mono/600.css'
import '@/styles/base.css'
import '@/styles/lite.css'
import '@/styles/defined.css'
import '@/styles/app.css'

export const metadata: Metadata = {
  title: 'Scope',
  description: 'Solution Center Hub: queue management, shift rota, reports, Knowledge Base and Copilot.',
  icons: { icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%23121212'/%3E%3Ctext x='16' y='21' font-family='Arial' font-weight='700' font-size='13' fill='%237cc0f2' text-anchor='middle'%3ESC%3C/text%3E%3C/svg%3E" },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-app-theme="light" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  )
}
