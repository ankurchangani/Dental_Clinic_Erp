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

const authInputClasses =
  'border-[#1E293B] bg-[#020B18]/80 text-[#F1F5F9] placeholder:text-[#94A3B8]/70 focus-visible:border-[#12B8F0] focus-visible:ring-[#12B8F0] focus-visible:ring-offset-[#0B1424]'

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
    formState: { errors },
  } = useForm<SignupFormData>({
    resolver: zodResolver(signupSchema),
  })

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
      toast({
        title: t('accountCreated'),
        description: result.emailSent === false ? result.message : t('checkEmail'),
      })

      // Redirect to verification pending page
      const emailSentQuery = result.emailSent === false ? '&emailSent=0' : ''
      router.push(`/verify-email?email=${encodeURIComponent(normalizedEmail)}${emailSentQuery}`)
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
    <Card className="border-[#1E293B] bg-[#0B1424]/95 text-[#F1F5F9] shadow-[0_20px_60px_rgba(2,11,24,0.75)] backdrop-blur-sm">
      <CardHeader className="gap-1.5 text-center">
        <div className="flex justify-center mb-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-linear-to-br from-[#12B8F0] to-[#0284C7] text-[#020B18] shadow-[0_0_20px_rgba(18,184,240,0.3)]">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
        </div>
        <h2 className="text-2xl font-bold leading-none tracking-tight text-[#F1F5F9]">
          {t('title')}
        </h2>
        <CardDescription className="text-[#94A3B8]">{t('subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="hospitalName" className="text-[#F1F5F9]">
                {t('hospitalNameLabel')}
              </Label>
              <Input
                id="hospitalName"
                placeholder={t('hospitalNamePlaceholder')}
                {...register('hospitalName')}
                disabled={busy}
                className={authInputClasses}
              />
              {errors.hospitalName && (
                <p className="text-sm text-destructive animate-fade-up">
                  {errors.hospitalName.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="adminName" className="text-[#F1F5F9]">
                {t('yourNameLabel')}
              </Label>
              <Input
                id="adminName"
                placeholder={t('yourNamePlaceholder')}
                {...register('adminName')}
                disabled={busy}
                className={authInputClasses}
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
              <Label htmlFor="email" className="text-[#F1F5F9]">
                {t('emailLabel')}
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
              <Label htmlFor="phone" className="text-[#F1F5F9]">
                {t('phoneLabel')}
              </Label>
              <Input
                id="phone"
                type="tel"
                placeholder="9876543210"
                {...register('phone')}
                disabled={busy}
                className={authInputClasses}
              />
              {errors.phone && (
                <p className="text-sm text-destructive animate-fade-up">{errors.phone.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="password" className="text-[#F1F5F9]">
                {t('passwordLabel')}
              </Label>
              <PasswordInput
                id="password"
                placeholder={t('passwordPlaceholder')}
                {...register('password')}
                disabled={busy}
                className={authInputClasses}
              />
              {errors.password && (
                <p className="text-sm text-destructive animate-fade-up">
                  {errors.password.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword" className="text-[#F1F5F9]">
                {t('confirmPasswordLabel')}
              </Label>
              <PasswordInput
                id="confirmPassword"
                placeholder={t('confirmPasswordPlaceholder')}
                hideLabel="Hide confirmation"
                showLabel="Show confirmation"
                {...register('confirmPassword')}
                disabled={busy}
                className={authInputClasses}
              />
              {errors.confirmPassword && (
                <p className="text-sm text-destructive animate-fade-up">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>
          </div>

          <Button
            type="submit"
            disabled={busy}
            className="mt-1 w-full bg-linear-to-r from-[#12B8F0] to-[#0284C7] text-[#020B18] font-semibold shadow-sm transition-all duration-200 hover:brightness-110 hover:shadow-[0_0_24px_rgba(18,184,240,0.35)]"
          >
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
            className="inline-flex items-center gap-1.5 font-medium text-[#12B8F0] transition-colors hover:text-[#38BDF8] hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#12B8F0] rounded-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('haveAccount')}
          </Link>
        </div>

        <div className="mt-4 text-center text-xs text-[#94A3B8]">{t('terms')}</div>
      </CardContent>
    </Card>
  )
}
