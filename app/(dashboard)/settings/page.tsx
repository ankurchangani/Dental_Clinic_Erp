'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Building2,
  Calendar,
  Receipt,
  MessageSquare,
  Database,
  Settings as SettingsIcon,
  Users,
  Shield,
  Link2,
  Sun,
  Moon,
  Monitor,
  Upload,
  BookOpen,
  Languages,
} from 'lucide-react'

const settingsCategories = [
  {
    key: 'setupGuide',
    icon: BookOpen,
    href: '/settings/setup-guide',
    color: 'text-warning bg-pastel-amber',
  },
  { key: 'clinic', icon: Building2, href: '/settings/clinic', color: 'text-info bg-pastel-blue' },
  {
    key: 'appointments',
    icon: Calendar,
    href: '/settings/appointments',
    color: 'text-success bg-pastel-mint',
  },
  {
    key: 'billing',
    icon: Receipt,
    href: '/settings/billing',
    color: 'text-primary bg-pastel-lavender',
  },
  {
    key: 'communications',
    icon: MessageSquare,
    href: '/settings/communications',
    color: 'text-warning bg-pastel-amber',
  },
  {
    key: 'procedures',
    icon: SettingsIcon,
    href: '/settings/procedures',
    color: 'text-danger bg-pastel-coral',
  },
  { key: 'users', icon: Users, href: '/staff', color: 'text-info bg-pastel-lavender' },
  { key: 'system', icon: Database, href: '/settings/system', color: 'text-danger bg-pastel-coral' },
  {
    key: 'security',
    icon: Shield,
    href: '/settings/security',
    color: 'text-primary bg-pastel-mint',
  },
  {
    key: 'integrations',
    icon: Link2,
    href: '/settings/integrations',
    color: 'text-info bg-pastel-blue',
  },
  {
    key: 'import',
    icon: Upload,
    href: '/settings/import',
    color: 'text-success bg-pastel-mint',
  },
  {
    key: 'profile',
    icon: Languages,
    href: '/settings/profile',
    color: 'text-primary bg-pastel-blue',
  },
]

export default function SettingsPage() {
  const t = useTranslations('settings.home')
  const { theme, setTheme } = useTheme()

  return (
    <div className="space-y-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <SettingsIcon className="w-8 h-8" />
          {t('title')}
        </h1>
        <p className="text-muted-foreground mt-2">{t('subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {settingsCategories.map((category) => (
          <Link key={category.href} href={category.href}>
            <Card className="h-full card-interactive">
              <CardHeader>
                <div
                  className={`w-12 h-12 rounded-lg flex items-center justify-center ${category.color} mb-3`}
                >
                  <category.icon className="w-6 h-6" />
                </div>
                <CardTitle className="text-xl">{t(`cat.${category.key}.title`)}</CardTitle>
                <CardDescription className="text-sm">
                  {t(`cat.${category.key}.desc`)}
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>

      {/* Appearance */}
      <div className="mt-8">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sun className="w-5 h-5" />
              {t('appearance')}
            </CardTitle>
            <CardDescription>{t('appearanceDesc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-3">
              {(
                [
                  { value: 'light', label: t('light'), icon: Sun },
                  { value: 'dark', label: t('dark'), icon: Moon },
                  { value: 'system', label: t('system'), icon: Monitor },
                ] as const
              ).map((opt) => (
                <Button
                  key={opt.value}
                  variant={theme === opt.value ? 'default' : 'outline'}
                  className="flex items-center gap-2"
                  onClick={() => setTheme(opt.value)}
                >
                  <opt.icon className="h-4 w-4" />
                  {opt.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick Info */}
      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('systemInformation')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('version')}</span>
              <span className="font-medium">1.0.0</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('database')}</span>
              <span className="font-medium">PostgreSQL (Supabase)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('environment')}</span>
              <span className="font-medium">{t('environmentProduction')}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('quickTips')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>• {t('tip1')}</p>
            <p>• {t('tip2')}</p>
            <p>• {t('tip3')}</p>
            <p>• {t('tip4')}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
