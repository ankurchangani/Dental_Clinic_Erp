import { NextResponse } from 'next/server'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { generateUniqueSlug, generateToken, PLAN_LIMITS } from '@/lib/api-helpers'
import { Plan, Role } from '@/lib/generated/prisma/enums'
import { sendVerificationEmail } from '@/lib/email-helpers'
import { logger } from '@/lib/logger'
import { syncCredentialAccount } from '@/lib/auth-credentials'
import { isEmailVerificationRequired } from '@/lib/auth-verification'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

const signupSchema = z.object({
  hospitalName: z.string().min(2, 'Hospital name must be at least 2 characters'),
  adminName: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  phone: z.string().min(10, 'Phone number must be at least 10 digits'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

export async function POST(request: Request) {
  try {
    const blocked = await protectRoute(request, 'authSignup')
    if (blocked) return blocked

    const body = await request.json()
    const validated = signupSchema.safeParse(body)

    if (!validated.success) {
      return NextResponse.json(
        { error: await translateError('Validation failed'), details: validated.error.flatten() },
        { status: 400 }
      )
    }

    const { hospitalName, adminName, email: rawEmail, phone, password } = validated.data
    const email = rawEmail.trim().toLowerCase()

    // Check if email already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      return NextResponse.json(
        { error: await translateError('An account with this email already exists') },
        { status: 409 }
      )
    }

    // Generate unique slug for the hospital
    const slug = await generateUniqueSlug(hospitalName)

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10)

    const verificationRequired = isEmailVerificationRequired()

    // Generate email verification token only when verification is enabled
    const verificationToken = verificationRequired ? generateToken(32) : null
    const verificationExpiry = verificationRequired
      ? new Date(Date.now() + 24 * 60 * 60 * 1000)
      : null

    // Create hospital and admin user in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Self-hosted: no plan tiers, so every clinic is unlimited.
      const hospital = await tx.hospital.create({
        data: {
          name: hospitalName,
          slug,
          email,
          phone,
          plan: Plan.SELF_HOSTED,
          isActive: true,
          onboardingCompleted: false,
          patientLimit: PLAN_LIMITS.SELF_HOSTED.patientLimit,
          staffLimit: PLAN_LIMITS.SELF_HOSTED.staffLimit,
          storageLimitMb: PLAN_LIMITS.SELF_HOSTED.storageLimitMb,
          emailVerificationToken: verificationToken,
          emailVerificationExpiry: verificationExpiry,
        },
      })

      // Create the admin user; mark email verified immediately when verification is disabled
      const user = await tx.user.create({
        data: {
          email,
          name: adminName,
          password: hashedPassword,
          phone,
          role: Role.ADMIN,
          isActive: true,
          isHospitalAdmin: true,
          ...(verificationRequired ? {} : { emailVerified: new Date(), emailVerifiedBa: true }),
          hospitalId: hospital.id,
          staff: {
            create: {
              employeeId: 'EMP001',
              firstName: adminName.split(' ')[0],
              lastName: adminName.split(' ').slice(1).join(' ') || '',
              email,
              phone,
              hospitalId: hospital.id,
            },
          },
        },
      })
      await syncCredentialAccount(tx, user.id, hashedPassword)

      return { hospital, user }
    })

    // Send verification email only when EMAIL_VERIFICATION_REQUIRED=true
    const emailSent = verificationRequired
      ? await sendVerificationEmail({
          hospitalId: result.hospital.id,
          to: email,
          userName: adminName,
          hospitalName,
          token: verificationToken!,
        })
      : false

    return NextResponse.json({
      success: true,
      verificationRequired,
      message: !verificationRequired
        ? 'Account created successfully. You can now sign in.'
        : emailSent
          ? 'Account created successfully. Please check your email to verify your account.'
          : 'Account created successfully. Please sign in to continue.',
      hospitalId: result.hospital.id,
      emailSent,
      // Development-only: show token when verification is enabled for testing
      ...(verificationRequired && process.env.NODE_ENV === 'development' && { verificationToken }),
    })
  } catch (error) {
    logger.error({ err: error }, 'Signup error:')
    return NextResponse.json(
      { error: await translateError('An error occurred during signup. Please try again.') },
      { status: 500 }
    )
  }
}
