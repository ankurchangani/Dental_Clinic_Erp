'use client'

import { useState, Suspense } from 'react'
import { signIn, oidcEnabled, signInWithOidc } from '@/lib/auth-client'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { PasswordInput } from '@/components/auth/password-input'
import { DentalBrandMark } from '@/components/auth/dental-hero-visual'
import { useAuthTransition } from '@/components/auth/auth-shell'

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
})

type LoginFormData = z.infer<typeof loginSchema>

const authInputClasses =
  'border-[#1E293B] bg-[#020B18]/80 text-[#F1F5F9] placeholder:text-[#94A3B8]/70 focus-visible:border-[#12B8F0] focus-visible:ring-[#12B8F0] focus-visible:ring-offset-[#0B1424]'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const t = useTranslations('auth.login')
  const tCommon = useTranslations('common')
  const { beginNavigation, isTransitioning } = useAuthTransition()
  const [isLoading, setIsLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard'

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  })

  const busy = isLoading || isSuccess || isTransitioning

  const onSubmit = async (data: LoginFormData) => {
    if (busy) return
    setIsLoading(true)

    try {
      const { error } = await signIn.email({
        email: data.email.trim().toLowerCase(),
        password: data.password,
      })

      if (error) {
        const message =
          error.status === 429
            ? 'Too many login attempts. Please wait a minute and try again.'
            : error.message && error.status !== 401
              ? error.message
              : t('invalidCredentials')
        toast({
          variant: 'destructive',
          title: t('loginFailed'),
          description: message,
        })
      } else {
        setIsSuccess(true)
        router.push(callbackUrl)
        router.refresh()
      }
    } catch {
      toast({
        variant: 'destructive',
        title: t('errorTitle'),
        description: tCommon('states.error'),
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="border-[#1E293B] bg-[#0B1424]/95 text-[#F1F5F9] shadow-[0_20px_60px_rgba(2,11,24,0.75)] backdrop-blur-sm">
      <CardHeader className="gap-1.5 text-center">
        <div className="flex justify-center mb-3">
          <DentalBrandMark className="h-12 w-12" />
        </div>
        <h2 className="text-2xl font-bold leading-none tracking-tight text-[#F1F5F9]">
          {t('heading')}
        </h2>
        <CardDescription className="text-[#94A3B8]">{t('subheading')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email" className="text-[#F1F5F9]">
              {t('email')}
            </Label>
            <Input
              id="email"
              type="email"
              placeholder={t('emailPlaceholder')}
              {...register('email')}
              disabled={busy}
              className={authInputClasses}
            />
            {errors.email && (
              <p className="text-sm text-destructive animate-fade-up">{errors.email.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-[#F1F5F9]">
                {t('password')}
              </Label>
              <Link
                href="/forgot-password"
                onClick={() => beginNavigation('forward', '/forgot-password')}
                className="text-sm text-[#12B8F0] transition-colors hover:text-[#38BDF8] hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#12B8F0] rounded-xs"
              >
                {t('forgotPassword')}
              </Link>
            </div>
            <PasswordInput
              id="password"
              placeholder={t('passwordPlaceholder')}
              {...register('password')}
              disabled={busy}
              className={authInputClasses}
            />
            {errors.password && (
              <p className="text-sm text-destructive animate-fade-up">{errors.password.message}</p>
            )}
          </div>

          <Button
            type="submit"
            disabled={busy}
            className="mt-1 w-full bg-linear-to-r from-[#12B8F0] to-[#0284C7] text-[#020B18] font-semibold shadow-sm transition-all duration-200 hover:brightness-110 hover:shadow-[0_0_24px_rgba(18,184,240,0.35)]"
          >
            {isSuccess ? (
              <span className="inline-flex items-center gap-2 animate-scale-in">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {t('submit')}
              </span>
            ) : (
              <>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {t('submit')}
              </>
            )}
          </Button>
        </form>

        {oidcEnabled && (
          <div className="mt-4">
            <Button
              type="button"
              variant="outline"
              className="w-full border-[#1E293B] bg-[#020B18]/60 text-[#F1F5F9] hover:bg-[#1E293B]/60 hover:text-[#F1F5F9]"
              disabled={busy}
              onClick={() => signInWithOidc(callbackUrl)}
            >
              {t('ssoButton')}
            </Button>
          </div>
        )}

        <div className="mt-6 text-center text-sm">
          <p className="text-[#94A3B8]">
            {t('noAccount')}{' '}
            <Link
              href="/signup"
              onClick={(e) => {
                if (busy) {
                  e.preventDefault()
                  return
                }
                beginNavigation('forward', '/signup')
              }}
              className="font-medium text-[#12B8F0] transition-colors hover:text-[#38BDF8] hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#12B8F0] rounded-xs"
            >
              {t('signUp')}
            </Link>
          </p>
        </div>

        <div className="mt-4 border-t border-[#1E293B] pt-4 text-center text-xs text-[#94A3B8]">
          <p>{t('demoCredentials')}</p>
          <p className="font-mono mt-1 text-[#F1F5F9]/85">admin@demo-dental.com / Admin@123</p>
        </div>
      </CardContent>
    </Card>
  )
}

export default function LoginPage() {
  const t = useTranslations('auth.login')
  return (
    <Suspense
      fallback={
        <Card className="border-[#1E293B] bg-[#0B1424]/95 text-[#F1F5F9] shadow-lg">
          <CardHeader className="gap-1.5 text-center">
            <div className="flex justify-center mb-3">
              <DentalBrandMark className="h-12 w-12" />
            </div>
            <h2 className="text-2xl font-bold leading-none tracking-tight text-[#F1F5F9]">
              {t('heading')}
            </h2>
            <CardDescription className="text-[#94A3B8]">{t('loading')}</CardDescription>
          </CardHeader>
        </Card>
      }
    >
      <LoginForm />
    </Suspense>
  )
}
