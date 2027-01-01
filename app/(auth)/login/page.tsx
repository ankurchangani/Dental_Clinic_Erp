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
    <Card className="shadow-md">
      <CardHeader className="gap-1.5 text-center">
        <div className="flex justify-center mb-3">
          <DentalBrandMark className="h-12 w-12" />
        </div>
        <h2 className="text-2xl font-bold leading-none tracking-tight text-foreground">
          {t('heading')}
        </h2>
        <CardDescription>{t('subheading')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">{t('email')}</Label>
            <Input
              id="email"
              type="email"
              placeholder={t('emailPlaceholder')}
              aria-invalid={Boolean(errors.email)}
              {...register('email')}
              disabled={busy}
              className={
                errors.email ? 'border-destructive focus-visible:ring-destructive' : undefined
              }
            />
            {errors.email && (
              <p className="text-sm text-destructive animate-fade-up">{errors.email.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">{t('password')}</Label>
              <Link
                href="/forgot-password"
                onClick={() => beginNavigation('forward', '/forgot-password')}
                className="text-sm font-medium text-primary transition-colors hover:text-[hsl(var(--primary-dark))] dark:hover:text-primary/80 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
              >
                {t('forgotPassword')}
              </Link>
            </div>
            <PasswordInput
              id="password"
              placeholder={t('passwordPlaceholder')}
              aria-invalid={Boolean(errors.password)}
              {...register('password')}
              disabled={busy}
              className={
                errors.password ? 'border-destructive focus-visible:ring-destructive' : undefined
              }
            />
            {errors.password && (
              <p className="text-sm text-destructive animate-fade-up">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" disabled={busy} className="mt-1 w-full font-semibold">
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
              className="w-full"
              disabled={busy}
              onClick={() => signInWithOidc(callbackUrl)}
            >
              {t('ssoButton')}
            </Button>
          </div>
        )}

        <div className="mt-6 text-center text-sm">
          <p className="text-muted-foreground">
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
              className="font-medium text-primary transition-colors hover:text-[hsl(var(--primary-dark))] dark:hover:text-primary/80 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
            >
              {t('signUp')}
            </Link>
          </p>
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
        <Card className="shadow-md">
          <CardHeader className="gap-1.5 text-center">
            <div className="flex justify-center mb-3">
              <DentalBrandMark className="h-12 w-12" />
            </div>
            <h2 className="text-2xl font-bold leading-none tracking-tight text-foreground">
              {t('heading')}
            </h2>
            <CardDescription>{t('loading')}</CardDescription>
          </CardHeader>
        </Card>
      }
    >
      <LoginForm />
    </Suspense>
  )
}
