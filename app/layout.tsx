import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import './globals.css'
import { Toaster } from '@/components/ui/toaster'
import { Providers } from '@/components/providers'

const inter = Inter({ subsets: ['latin'] })

const rawAppUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL
let resolvedMetadataBase: URL | undefined
if (rawAppUrl) {
  try {
    resolvedMetadataBase = new URL(rawAppUrl)
  } catch {
    resolvedMetadataBase = undefined
  }
}

export const metadata: Metadata = {
  ...(resolvedMetadataBase ? { metadataBase: resolvedMetadataBase } : {}),
  applicationName: 'DentWise',
  title: {
    default: 'DentWise – Dental Practice Management Platform',
    template: '%s | DentWise',
  },
  description:
    'DentWise is an intelligent dental clinic management platform designed to simplify patient management, appointments, treatments, billing, prescriptions, clinic operations, and dental practice workflows.',
  keywords: [
    'DentWise',
    'Dental ERP',
    'Dental Clinic Management Software',
    'Dental Practice Management',
    'Dental Patient Management',
    'Dental Appointment Management',
    'Dental Billing Software',
    'Healthcare Management Platform',
    'Dental Clinic Software',
  ],
  manifest: '/manifest.json',
  openGraph: {
    type: 'website',
    siteName: 'DentWise',
    title: 'DentWise – Smarter Dental Practice Management',
    description:
      'Manage patients, appointments, billing, treatments, and clinic operations with DentWise.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'DentWise – Dental Practice Management Platform',
    description: 'Smarter dental clinic management with DentWise.',
  },
  robots: {
    index: true,
    follow: true,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'DentWise',
  },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'DentWise',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  description:
    'DentWise is an intelligent dental clinic management platform designed to simplify patient management, appointments, treatments, billing, prescriptions, clinic operations, and dental practice workflows.',
}

export const viewport: Viewport = {
  themeColor: '#0891B2',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale()
  const messages = await getMessages()

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={inter.className} suppressHydrationWarning>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            {children}
            <Toaster />
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
