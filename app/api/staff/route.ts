import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole, checkStaffLimit } from '@/lib/api-helpers'
import bcrypt from 'bcryptjs'
import { logger } from '@/lib/logger'
import { syncCredentialAccount } from '@/lib/auth-credentials'
import { PasswordPolicyError, assertPasswordAllowed } from '@/lib/password-policy.server'
import { redactStaff } from '@/lib/staff-privacy'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

// GET - List staff members
export async function GET(request: NextRequest) {
  const { error, hospitalId, session } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (session?.user?.id) {
    const blocked = await protectRoute(request, 'admin', { userId: session.user.id })
    if (blocked) return blocked
  }

  try {
    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '10')
    const search = searchParams.get('search') || ''
    const role = searchParams.get('role') || ''
    const status = searchParams.get('status') || ''
    const all = searchParams.get('all') === 'true'

    const skip = (page - 1) * limit

    const where: any = { hospitalId }

    if (status === 'active') {
      where.isActive = true
    } else if (status === 'inactive') {
      where.isActive = false
    }

    if (search) {
      where.OR = [
        { firstName: { contains: search } },
        { lastName: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
        { employeeId: { contains: search } },
      ]
    }

    if (role && role !== 'all') {
      where.user = {
        role: role,
      }
    }

    const [staff, total] = await Promise.all([
      prisma.staff.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              role: true,
              isActive: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: all ? undefined : skip,
        take: all ? undefined : limit,
      }),
      prisma.staff.count({ where }),
    ])

    return NextResponse.json({
      staff:
        session?.user.role === 'ADMIN'
          ? staff
          : staff.map((s) => (s.userId === session?.user.id ? s : redactStaff(s))),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    logger.error({ err: error }, 'Error fetching staff:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch staff') },
      { status: 500 }
    )
  }
}

// Helper to generate employee ID
async function generateEmployeeId(hospitalId: string): Promise<string> {
  const year = new Date().getFullYear().toString().slice(-2)
  const lastStaff = await prisma.staff.findFirst({
    where: {
      hospitalId,
      employeeId: {
        startsWith: `EMP${year}`,
      },
    },
    orderBy: { employeeId: 'desc' },
  })

  let nextNum = 1
  if (lastStaff) {
    const parsedNum = parseInt(lastStaff.employeeId.slice(-4), 10)
    if (!Number.isNaN(parsedNum)) {
      nextNum = parsedNum + 1
    }
  }

  return `EMP${year}${nextNum.toString().padStart(4, '0')}`
}

// POST - Create new staff member
export async function POST(request: NextRequest) {
  const { error, hospitalId, session } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (session?.user?.id) {
    const blocked = await protectRoute(request, 'admin', { userId: session.user.id })
    if (blocked) return blocked
  }

  try {
    // Only admin can create staff
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
    }

    // Check staff limit
    const limitCheck = await checkStaffLimit(hospitalId)
    if (!limitCheck.allowed) {
      return NextResponse.json(
        {
          error: await translateError(
            'Staff limit reached. Your plan allows {max} staff members. Current: {current}.',
            { max: limitCheck.max, current: limitCheck.current }
          ),
        },
        { status: 403 }
      )
    }

    const body = await request.json()
    const {
      firstName,
      lastName,
      email: rawEmail,
      phone,
      role,
      password,
      dateOfBirth,
      gender,
      alternatePhone,
      address,
      city,
      state,
      pincode,
      aadharNumber,
      panNumber,
      qualification,
      specialization,
      licenseNumber,
      joiningDate,
      salary,
      bankAccountNo,
      bankIfsc,
      emergencyContact,
      emergencyPhone,
    } = body

    // Validate required fields
    if (!firstName || !lastName || !rawEmail || !phone || !role || !password) {
      return NextResponse.json(
        {
          error: await translateError(
            'Missing required fields: firstName, lastName, email, phone, role, password'
          ),
        },
        { status: 400 }
      )
    }

    const email = String(rawEmail).trim().toLowerCase()

    // Check if email already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      return NextResponse.json(
        { error: await translateError('Email already registered') },
        { status: 400 }
      )
    }

    // The clinic's password rules (Settings → Security).
    try {
      await assertPasswordAllowed(hospitalId, password)
    } catch (err) {
      if (err instanceof PasswordPolicyError) {
        return NextResponse.json(
          { error: await translateError(err.message), code: err.code },
          { status: 400 }
        )
      }
      throw err
    }

    // Generate employee ID
    const employeeId = await generateEmployeeId(hospitalId)

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10)

    const normalizedGender =
      gender === 'MALE' || gender === 'FEMALE' || gender === 'OTHER' ? gender : null
    const parsedSalary =
      salary !== undefined && salary !== null && String(salary).trim() !== ''
        ? Number(salary)
        : null
    const safeSalary = parsedSalary !== null && Number.isFinite(parsedSalary) ? parsedSalary : null
    const parsedDob = dateOfBirth ? new Date(dateOfBirth) : null
    const safeDob = parsedDob && !Number.isNaN(parsedDob.getTime()) ? parsedDob : null
    const parsedJoining = joiningDate ? new Date(joiningDate) : new Date()
    const safeJoining = !Number.isNaN(parsedJoining.getTime()) ? parsedJoining : new Date()

    // Create user and staff in transaction
    const result = await prisma.$transaction(async (tx) => {
      // Create user account
      const user = await tx.user.create({
        data: {
          email,
          password: hashedPassword,
          // The admin chose this password, so it only gets them in once:
          // they're asked for their own at their first sign-in.
          mustChangePassword: true,
          name: `${firstName} ${lastName}`,
          phone,
          role,
          isActive: true,
          hospitalId,
        },
      })
      await syncCredentialAccount(tx, user.id, hashedPassword)

      // Create staff profile
      const staff = await tx.staff.create({
        data: {
          userId: user.id,
          hospitalId,
          employeeId,
          firstName,
          lastName,
          email,
          phone,
          alternatePhone: alternatePhone || null,
          dateOfBirth: safeDob,
          gender: normalizedGender,
          address: address || null,
          city: city || null,
          state: state || null,
          pincode: pincode || null,
          aadharNumber: aadharNumber || null,
          panNumber: panNumber || null,
          qualification: qualification || null,
          specialization: specialization || null,
          licenseNumber: licenseNumber || null,
          joiningDate: safeJoining,
          salary: safeSalary,
          bankAccountNo: bankAccountNo || null,
          bankIfsc: bankIfsc || null,
          emergencyContact: emergencyContact || null,
          emergencyPhone: emergencyPhone || null,
          isActive: true,
        },
        include: {
          user: {
            select: {
              id: true,
              role: true,
              isActive: true,
              email: true,
            },
          },
        },
      })

      return staff
    })

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    logger.error({ err: error }, 'Error creating staff:')
    return NextResponse.json(
      { error: await translateError('Failed to create staff member') },
      { status: 500 }
    )
  }
}
