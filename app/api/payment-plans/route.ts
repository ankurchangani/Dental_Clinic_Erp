import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

// GET /api/payment-plans — List payment plans
export async function GET(req: NextRequest) {
  const { error, hospitalId, user } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (user?.id) {
    const blocked = await protectRoute(req, 'billing', { userId: user.id })
    if (blocked) return blocked
  }

  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')
    const patientId = searchParams.get('patientId')
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')

    const where: any = { hospitalId }
    if (status) where.status = status
    if (patientId) where.patientId = patientId

    const [plans, total] = await Promise.all([
      prisma.paymentPlan.findMany({
        where,
        include: {
          patient: {
            select: { id: true, patientId: true, firstName: true, lastName: true, phone: true },
          },
          invoice: {
            select: { id: true, invoiceNo: true, totalAmount: true, balanceAmount: true },
          },
          schedules: {
            orderBy: { installmentNo: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.paymentPlan.count({ where }),
    ])

    // Summary counts
    const [activeCount, completedCount, defaultedCount, totalOutstanding] = await Promise.all([
      prisma.paymentPlan.count({ where: { hospitalId, status: 'ACTIVE' } }),
      prisma.paymentPlan.count({ where: { hospitalId, status: 'COMPLETED' } }),
      prisma.paymentPlan.count({ where: { hospitalId, status: 'DEFAULTED' } }),
      prisma.paymentPlanSchedule.aggregate({
        where: {
          plan: { hospitalId },
          status: { in: ['PENDING', 'OVERDUE'] },
        },
        _sum: { amount: true },
      }),
    ])

    return NextResponse.json({
      plans: plans.map((plan) => ({
        ...plan,
        totalAmount: Number(plan.totalAmount),
        downPayment: Number(plan.downPayment),
        interestRate: Number(plan.interestRate),
        schedules: plan.schedules.map((s) => ({
          ...s,
          amount: Number(s.amount),
          paidAmount: s.paidAmount ? Number(s.paidAmount) : null,
        })),
        paidInstallments: plan.schedules.filter((s) => s.status === 'PAID').length,
        overdueInstallments: plan.schedules.filter((s) => s.status === 'OVERDUE').length,
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      summary: {
        active: activeCount,
        completed: completedCount,
        defaulted: defaultedCount,
        totalOutstanding: Number(totalOutstanding._sum.amount || 0),
      },
    })
  } catch (err) {
    logger.error({ err }, 'Error fetching payment plans:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch payment plans') },
      { status: 500 }
    )
  }
}

// POST /api/payment-plans — Create a new payment plan
export async function POST(req: NextRequest) {
  const { error, hospitalId, session } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (session?.user?.id) {
    const blocked = await protectRoute(req, 'billing', { userId: session.user.id })
    if (blocked) return blocked
  }

  try {
    if (!['ADMIN', 'ACCOUNTANT', 'RECEPTIONIST'].includes(session.user.role)) {
      return NextResponse.json(
        { error: await translateError('Insufficient permissions') },
        { status: 403 }
      )
    }

    const body = await req.json()
    const {
      invoiceId,
      installments,
      frequency = 'MONTHLY',
      downPayment = 0,
      downPaymentMethod = 'CASH',
      interestRate = 0,
      startDate,
      notes,
    } = body

    if (!invoiceId || !installments || !startDate) {
      return NextResponse.json(
        { error: await translateError('Invoice, installments count, and start date are required') },
        { status: 400 }
      )
    }

    if (installments < 2 || installments > 60) {
      return NextResponse.json(
        { error: await translateError('Installments must be between 2 and 60') },
        { status: 400 }
      )
    }

    const round2 = (n: number) => Math.round(n * 100) / 100
    const dpRaw = Number(downPayment ?? 0)
    const rateRaw = Number(interestRate ?? 0)

    if (!Number.isFinite(dpRaw) || dpRaw < 0) {
      return NextResponse.json(
        { error: await translateError('Down payment must be zero or positive') },
        { status: 400 }
      )
    }
    if (!Number.isFinite(rateRaw) || rateRaw < 0 || rateRaw > 100) {
      return NextResponse.json(
        { error: await translateError('Interest rate must be between 0 and 100') },
        { status: 400 }
      )
    }

    // Fetch the invoice
    const invoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, hospitalId },
    })
    if (!invoice) {
      return NextResponse.json(
        { error: await translateError('Invoice not found') },
        { status: 404 }
      )
    }

    if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
      return NextResponse.json(
        {
          error: await translateError('Cannot create payment plan for a paid or cancelled invoice'),
        },
        { status: 400 }
      )
    }

    // Check if invoice already has an active plan
    const existingPlan = await prisma.paymentPlan.findFirst({
      where: { invoiceId, hospitalId, status: 'ACTIVE' },
    })
    if (existingPlan) {
      return NextResponse.json(
        { error: await translateError('This invoice already has an active payment plan') },
        { status: 409 }
      )
    }

    const balanceAmount = Number(invoice.balanceAmount)
    const dpAmount = Math.min(round2(dpRaw), balanceAmount)

    // Calculate total with interest
    const principal = round2(balanceAmount - dpAmount)
    if (principal <= 0) {
      return NextResponse.json(
        {
          error: await translateError(
            'Down payment covers full invoice balance; record a direct payment instead'
          ),
        },
        { status: 400 }
      )
    }

    const rate = rateRaw / 100
    const totalWithInterest = round2(principal * (1 + rate))
    const installmentAmount = Math.ceil((totalWithInterest / installments) * 100) / 100

    // Generate schedule
    const planStartDate = new Date(startDate)
    const schedules: Array<{
      installmentNo: number
      amount: number
      dueDate: Date
    }> = []

    for (let i = 0; i < installments; i++) {
      const dueDate = new Date(planStartDate)

      switch (frequency) {
        case 'WEEKLY':
          dueDate.setDate(dueDate.getDate() + i * 7)
          break
        case 'BIWEEKLY':
          dueDate.setDate(dueDate.getDate() + i * 14)
          break
        case 'MONTHLY':
        default:
          dueDate.setMonth(dueDate.getMonth() + i)
          break
      }

      // Last installment adjusts for rounding
      const amount =
        i === installments - 1
          ? Math.round((totalWithInterest - installmentAmount * (installments - 1)) * 100) / 100
          : installmentAmount

      schedules.push({
        installmentNo: i + 1,
        amount,
        dueDate,
      })
    }

    // Create the plan with schedules (and record down payment on the invoice) atomically
    const plan = await prisma.$transaction(async (tx) => {
      if (dpAmount > 0) {
        const lastPayment = await tx.payment.findFirst({
          where: { hospitalId },
          orderBy: { createdAt: 'desc' },
          select: { paymentNo: true },
        })
        let nextNum = 1
        if (lastPayment?.paymentNo) {
          const match = lastPayment.paymentNo.match(/(\d+)$/)
          if (match) nextNum = parseInt(match[1], 10) + 1
        }
        const paymentNo = `PAY${String(nextNum).padStart(5, '0')}`

        await tx.payment.create({
          data: {
            hospitalId,
            paymentNo,
            invoiceId,
            amount: dpAmount,
            paymentMethod: downPaymentMethod as any,
            notes: 'Payment plan down payment',
            status: 'COMPLETED',
          },
        })

        const currentPaid = Number(invoice.paidAmount ?? 0)
        const invoiceTotal = Number(invoice.totalAmount ?? balanceAmount)
        const newPaidAmount = Math.min(invoiceTotal, round2(currentPaid + dpAmount))
        const newBalance = Math.max(0, round2(invoiceTotal - newPaidAmount))

        await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            paidAmount: newPaidAmount,
            balanceAmount: newBalance,
            status: (newBalance <= 0 ? 'PAID' : 'PARTIALLY_PAID') as any,
          },
        })
      }

      const newPlan = await tx.paymentPlan.create({
        data: {
          hospitalId,
          invoiceId,
          patientId: invoice.patientId,
          totalAmount: round2(totalWithInterest + dpAmount),
          downPayment: dpAmount,
          installments,
          frequency: frequency as any,
          interestRate: rateRaw,
          startDate: planStartDate,
          nextDueDate: schedules[0]?.dueDate || planStartDate,
          notes,
          createdBy: session.user.id,
          schedules: {
            create: schedules.map((s) => ({
              installmentNo: s.installmentNo,
              amount: s.amount,
              dueDate: s.dueDate,
            })),
          },
        },
        include: {
          schedules: { orderBy: { installmentNo: 'asc' } },
          patient: {
            select: { id: true, patientId: true, firstName: true, lastName: true },
          },
          invoice: {
            select: { id: true, invoiceNo: true },
          },
        },
      })

      return newPlan
    })

    return NextResponse.json(plan, { status: 201 })
  } catch (err) {
    logger.error({ err }, 'Error creating payment plan:')
    return NextResponse.json(
      { error: await translateError('Failed to create payment plan') },
      { status: 500 }
    )
  }
}
