'use client'

import { useState, useEffect, Suspense } from 'react'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Loader2, CheckCircle2, XCircle, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

function VerifyEmailContent() {
  const t = useTranslations('auth.verifyEmail')
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'pending'>('loading')
  const [message, setMessage] = useState('')
  const [isResending, setIsResending] = useState(false)

  const token = searchParams.get('token')
  const email = searchParams.get('email')
  const emailSentParam = searchParams.get('emailSent')

  useEffect(() => {
    if (token) {
      verifyEmail(token)
    } else if (email) {
      setStatus('pending')
      setMessage(
        emailSentParam === '0'
          ? `Account created for ${email}. SMTP is not configured on the server yet, so no verification email was sent — you can sign in directly below.`
          : t('pendingMsg', { email })
      )
    } else {
      setStatus('error')
      setMessage(t('noToken'))
    }
  }, [token, email, emailSentParam, t])

  const verifyEmail = async (verificationToken: string) => {
    try {
      const response = await fetch('/api/public/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verificationToken }),
      })

      const result = await response.json()

      if (response.ok) {
        setStatus('success')
        setMessage(t('successMsg'))
        toast({
          title: t('toastVerifiedTitle'),
          description: t('toastVerifiedDesc'),
        })
      } else {
        setStatus('error')
        setMessage(result.error || t('failMsg'))
      }
    } catch {
      setStatus('error')
      setMessage(t('errorMsg'))
    }
  }

  const resendVerification = async () => {
    if (!email || isResending) return
    setIsResending(true)

    try {
      const response = await fetch('/api/public/verify-email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const result = await response.json()

      if (!response.ok) {
        toast({
          variant: 'destructive',
          title: t('titleError'),
          description: result.error || t('errorMsg'),
        })
        return
      }

      if (result.emailSent) {
        toast({
          title: t('resendToastTitle'),
          description: t('resendToastDesc'),
        })
      } else {
        toast({
          title: result.alreadyVerified ? t('titleSuccess') : 'Email delivery pending',
          description: result.message,
        })
      }
    } catch {
      toast({
        variant: 'destructive',
        title: t('titleError'),
        description: t('errorMsg'),
      })
    } finally {
      setIsResending(false)
    }
  }

  return (
    <Card className="shadow-lg">
      <CardHeader className="space-y-1 text-center">
        <div className="flex justify-center mb-4">
          {status === 'loading' && (
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          )}
          {status === 'success' && (
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
              <CheckCircle2 className="h-6 w-6 text-green-600" />
            </div>
          )}
          {status === 'error' && (
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
              <XCircle className="h-6 w-6 text-red-600" />
            </div>
          )}
          {status === 'pending' && (
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100">
              <Mail className="h-6 w-6 text-blue-600" />
            </div>
          )}
        </div>
        <CardTitle className="text-2xl font-bold">
          {status === 'loading' && t('titleLoading')}
          {status === 'success' && t('titleSuccess')}
          {status === 'error' && t('titleError')}
          {status === 'pending' && t('titlePending')}
        </CardTitle>
        <CardDescription className="text-base">{message}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status === 'success' && (
          <Button asChild className="w-full">
            <Link href="/login">{t('continueToLogin')}</Link>
          </Button>
        )}

        {status === 'error' && (
          <div className="space-y-2">
            <Button asChild variant="outline" className="w-full">
              <Link href="/signup">{t('trySignup')}</Link>
            </Button>
            <Button asChild variant="ghost" className="w-full">
              <Link href="/login">{t('backToLogin')}</Link>
            </Button>
          </div>
        )}

        {status === 'pending' && (
          <div className="space-y-4">
            <div className="text-center text-sm text-muted-foreground">
              <p>{t('noEmailQ')}</p>
              <p>{t('checkSpam')}</p>
            </div>
            <Button
              variant="outline"
              className="w-full"
              onClick={resendVerification}
              disabled={isResending}
            >
              {isResending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('resendButton')}
            </Button>
            <Button asChild variant="ghost" className="w-full">
              <Link href="/login">{t('backToLogin')}</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function VerifyEmailFallback() {
  const t = useTranslations('auth.verifyEmail')
  return (
    <Card className="shadow-lg">
      <CardHeader className="space-y-1 text-center">
        <div className="flex justify-center mb-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        </div>
        <CardTitle className="text-2xl font-bold">{t('loading')}</CardTitle>
      </CardHeader>
    </Card>
  )
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyEmailFallback />}>
      <VerifyEmailContent />
    </Suspense>
  )
}
