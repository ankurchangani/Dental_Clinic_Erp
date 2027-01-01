import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { generateToken } from '@/lib/api-helpers'
import { sendVerificationEmail } from '@/lib/email-helpers'
import { isEmailVerificationRequired } from '@/lib/auth-verification'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

const resendSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
})

export async function POST(request: NextRequest) {
  try {
    const blocked = await protectRoute(request, 'authVerifyResend')
    if (blocked) return blocked

    const body = await request.json()
    const validated = resendSchema.safeParse(body)

    if (!validated.success) {
      return NextResponse.json(
        { error: await translateError('Please enter a valid email address') },
        { status: 400 }
      )
    }

    const email = validated.data.email.toLowerCase()

    if (!isEmailVerificationRequired()) {
      return NextResponse.json({
        success: true,
        verificationRequired: false,
        emailSent: false,
        alreadyVerified: true,
        message: 'Email verification is currently disabled. You can log in directly.',
      })
    }

    const hospital = await prisma.hospital.findFirst({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerificationToken: true,
      },
    })

    // Return uniform response if hospital not found or already verified so we
    // don't leak registered emails.
    if (!hospital || !hospital.emailVerificationToken) {
      return NextResponse.json({
        success: true,
        emailSent: false,
        alreadyVerified: Boolean(hospital && !hospital.emailVerificationToken),
        message:
          hospital && !hospital.emailVerificationToken
            ? 'Your email is already verified. You can log in.'
            : 'If an unverified account exists for this email, a verification link has been sent.',
      })
    }

    const verificationToken = generateToken(32)
    const verificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000)

    await prisma.hospital.update({
      where: { id: hospital.id },
      data: {
        emailVerificationToken: verificationToken,
        emailVerificationExpiry: verificationExpiry,
      },
    })

    const adminUser = await prisma.user.findFirst({
      where: { hospitalId: hospital.id, email: hospital.email },
      select: { name: true },
    })

    const emailSent = await sendVerificationEmail({
      hospitalId: hospital.id,
      to: hospital.email,
      userName: adminUser?.name || hospital.name,
      hospitalName: hospital.name,
      token: verificationToken,
    })

    return NextResponse.json({
      success: true,
      verificationRequired: true,
      emailSent,
      message: emailSent
        ? 'Verification email sent. Please check your inbox.'
        : 'Unable to send verification email right now. You can log in directly or try again later.',
    })
  } catch (error) {
    logger.error({ err: error }, 'Resend verification email error:')
    return NextResponse.json(
      { error: await translateError('An error occurred. Please try again.') },
      { status: 500 }
    )
  }
}
