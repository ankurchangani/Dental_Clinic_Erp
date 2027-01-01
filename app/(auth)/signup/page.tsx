'use client'

import { useState, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, Building2, ArrowLeft, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { signIn } from '@/lib/auth-client'
import { PasswordInput } from '@/components/auth/password-input'
import { useAuthTransition } from '@/components/auth/auth-shell'

type SignupFormData = {
  hospitalName: string
  adminName: string
  email: string
  phone: string
  password: string
  confirmPassword: string
}

function getPasswordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0
  let score = 0
  if (password.length >= 8) score += 1
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
  if (/[0-9]/.test(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1
  return Math.max(1, score) as 1 | 2 | 3 | 4
}

export default function SignupPage() {
  const t = useTranslations('auth.signup')
  const router = useRouter()
  const { toast } = useToast()
  const { beginNavigation, isTransitioning } = useAuthTransition()
  const [isLoading, setIsLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)

  const signupSchema = useMemo(
    () =>
      z
        .object({
          hospitalName: z.string().min(2, t('vHospitalName')),
          adminName: z.string().min(2, t('vAdminName')),
          email: z.string().trim().email(t('vEmail')),
          phone: z.string().min(10, t('vPhone')),
          password: z.string().min(8, t('vPassword')),
          confirmPassword: z.string(),
        })
        .refine((data) => data.password === data.confirmPassword, {
          message: t('vPasswordMatch'),
          path: ['confirmPassword'],
        }),
    [t]
  )

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<SignupFormData>({
    resolver: zodResolver(signupSchema),
  })

  const passwordValue = watch('password') ?? ''
  const passwordStrength = getPasswordStrength(passwordValue)

  const busy = isLoading || isSuccess || isTransitioning

  const onSubmit = async (data: SignupFormData) => {
    if (busy) return
    setIsLoading(true)

    const normalizedEmail = data.email.trim().toLowerCase()

    try {
      const response = await fetch('/api/public/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hospitalName: data.hospitalName,
          adminName: data.adminName,
          email: normalizedEmail,
          phone: data.phone,
          password: data.password,
        }),
      })

      const result = await response.json()

      if (!response.ok) {
        toast({
          variant: 'destructive',
          title: t('signupFailed'),
          description: result.error || t('somethingWrong'),
        })
        return
      }

      setIsSuccess(true)

      if (result.verificationRequired) {
        toast({
          title: t('accountCreated'),
          description: t('checkEmail'),
        })
        router.push(`/verify-email?email=${encodeURIComponent(normalizedEmail)}`)
        return
      }

      // Sign in automatically when email verification is not required so the
      // user continues directly into onboarding / dashboard.
      const signInResult = await signIn.email({
        email: normalizedEmail,
        password: data.password,
      })

      if (signInResult?.error) {
        toast({
          title: t('accountCreated'),
          description: t('signInToContinue'),
        })
        router.push('/login')
        return
      }

      toast({
        title: t('accountCreated'),
        description: t('accountReady'),
      })
      router.push('/dashboard')
      router.refresh()
    } catch {
      toast({
        variant: 'destructive',
        title: t('errorTitle'),
        description: t('somethingWrong'),
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="shadow-md">
      <CardHeader className="gap-1.5 text-center">
        <div className="flex justify-center mb-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-pastel-mint text-primary border border-primary/15 shadow-xs">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
        </div>
        <h2 className="text-2xl font-bold leading-none tracking-tight text-foreground">
          {t('title')}
        </h2>
        <CardDescription>{t('subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="hospitalName">{t('hospitalNameLabel')}</Label>
              <Input
                id="hospitalName"
                placeholder={t('hospitalNamePlaceholder')}
                aria-invalid={Boolean(errors.hospitalName)}
                {...register('hospitalName')}
                disabled={busy}
                className={
                  errors.hospitalName
                    ? 'border-destructive focus-visible:ring-destructive'
                    : undefined
                }
              />
              {errors.hospitalName && (
                <p className="text-sm text-destructive animate-fade-up">
                  {errors.hospitalName.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="adminName">{t('yourNameLabel')}</Label>
              <Input
                id="adminName"
                placeholder={t('yourNamePlaceholder')}
                aria-invalid={Boolean(errors.adminName)}
                {...register('adminName')}
                disabled={busy}
                className={
                  errors.adminName ? 'border-destructive focus-visible:ring-destructive' : undefined
                }
              />
              {errors.adminName && (
                <p className="text-sm text-destructive animate-fade-up">
                  {errors.adminName.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">{t('emailLabel')}</Label>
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
              <Label htmlFor="phone">{t('phoneLabel')}</Label>
              <Input
                id="phone"
                type="tel"
                placeholder="9876543210"
                aria-invalid={Boolean(errors.phone)}
                {...register('phone')}
                disabled={busy}
                className={
                  errors.phone ? 'border-destructive focus-visible:ring-destructive' : undefined
                }
              />
              {errors.phone && (
                <p className="text-sm text-destructive animate-fade-up">{errors.phone.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">{t('passwordLabel')}</Label>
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
              {passwordStrength > 0 && (
                <div className="space-y-1 animate-fade-in" aria-live="polite">
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((level) => (
                      <span
                        key={level}
                        className={
                          level <= passwordStrength
                            ? passwordStrength === 1
                              ? 'h-1 rounded-full bg-danger transition-colors'
                              : passwordStrength === 2
                                ? 'h-1 rounded-full bg-warning transition-colors'
                                : passwordStrength === 3
                                  ? 'h-1 rounded-full bg-info transition-colors'
                                  : 'h-1 rounded-full bg-success transition-colors'
                            : 'h-1 rounded-full bg-muted transition-colors'
                        }
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {passwordStrength === 1
                      ? t('strengthWeak')
                      : passwordStrength === 2
                        ? t('strengthFair')
                        : passwordStrength === 3
                          ? t('strengthGood')
                          : t('strengthStrong')}
                  </p>
                </div>
              )}
              {errors.password && (
                <p className="text-sm text-destructive animate-fade-up">
                  {errors.password.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword">{t('confirmPasswordLabel')}</Label>
              <PasswordInput
                id="confirmPassword"
                placeholder={t('confirmPasswordPlaceholder')}
                hideLabel="Hide confirmation"
                showLabel="Show confirmation"
                aria-invalid={Boolean(errors.confirmPassword)}
                {...register('confirmPassword')}
                disabled={busy}
                className={
                  errors.confirmPassword
                    ? 'border-destructive focus-visible:ring-destructive'
                    : undefined
                }
              />
              {errors.confirmPassword && (
                <p className="text-sm text-destructive animate-fade-up">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>
          </div>

          <Button type="submit" disabled={busy} className="mt-1 w-full font-semibold">
            {isSuccess ? (
              <span className="inline-flex items-center gap-2 animate-scale-in">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {t('accountCreated')}
              </span>
            ) : (
              <>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {t('createAccount')}
              </>
            )}
          </Button>
        </form>

        <div className="mt-6 text-center text-sm">
          <Link
            href="/login"
            onClick={(e) => {
              if (busy) {
                e.preventDefault()
                return
              }
              beginNavigation('backward', '/login')
            }}
            className="inline-flex items-center gap-1.5 font-medium text-primary transition-colors hover:text-[hsl(var(--primary-dark))] dark:hover:text-primary/80 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('haveAccount')}
          </Link>
        </div>

        <div className="mt-4 text-center text-xs text-muted-foreground">{t('terms')}</div>
      </CardContent>
    </Card>
  )
}
