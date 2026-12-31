import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

interface SearchResult {
  id: string
  label: string
  sublabel: string
  href: string
}

export async function GET(req: NextRequest) {
  const { error, user, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (user?.id) {
    const blocked = await protectRoute(req, 'admin', { userId: user.id })
    if (blocked) return blocked
  }

  const q = new URL(req.url).searchParams.get('q')?.trim() || ''
  if (q.length < 2) {
    return NextResponse.json({
      patients: [],
      appointments: [],
      invoices: [],
      staff: [],
      treatments: [],
    })
  }

  try {
    const lower = q.toLowerCase()
    const tokens = q.split(/\s+/).filter(Boolean)
    const matchesKeyword = (keywords: string[]) =>
      keywords.some((k) => lower === k || (lower.length >= 4 && k.startsWith(lower)))

    const isPatientKeyword = matchesKeyword(['patient', 'patients'])
    const isAppointmentKeyword = matchesKeyword(['appointment', 'appointments', 'schedule'])
    const isInvoiceKeyword = matchesKeyword(['invoice', 'invoices', 'billing', 'payment', 'bill'])
    const isStaffKeyword = matchesKeyword(['doctor', 'doctors', 'staff'])
    const isTreatmentKeyword = matchesKeyword(['treatment', 'treatments', 'procedure'])

    const patientTokenWhere = tokens.map((token) => ({
      OR: [
        { patientId: { contains: token } },
        { firstName: { contains: token } },
        { lastName: { contains: token } },
        { phone: { contains: token } },
        { email: { contains: token } },
      ],
    }))

    const appointmentTokenWhere = tokens.map((token) => ({
      OR: [
        { appointmentNo: { contains: token } },
        { patient: { firstName: { contains: token } } },
        { patient: { lastName: { contains: token } } },
        { patient: { phone: { contains: token } } },
        { doctor: { firstName: { contains: token } } },
        { doctor: { lastName: { contains: token } } },
      ],
    }))

    const invoiceTokenWhere = tokens.map((token) => ({
      OR: [
        { invoiceNo: { contains: token } },
        { patient: { firstName: { contains: token } } },
        { patient: { lastName: { contains: token } } },
        { patient: { patientId: { contains: token } } },
      ],
    }))

    const staffTokenWhere = tokens.map((token) => ({
      OR: [
        { firstName: { contains: token } },
        { lastName: { contains: token } },
        { phone: { contains: token } },
        { email: { contains: token } },
        { employeeId: { contains: token } },
        { specialization: { contains: token } },
      ],
    }))

    const treatmentTokenWhere = tokens.map((token) => ({
      OR: [
        { treatmentNo: { contains: token } },
        { patient: { firstName: { contains: token } } },
        { patient: { lastName: { contains: token } } },
        { patient: { patientId: { contains: token } } },
        { procedure: { name: { contains: token } } },
      ],
    }))

    const [patients, appointments, invoices, staff, treatments] = await Promise.all([
      // Patients
      prisma.patient.findMany({
        where: isPatientKeyword
          ? { hospitalId, isActive: true }
          : { hospitalId, isActive: true, AND: patientTokenWhere },
        select: { id: true, patientId: true, firstName: true, lastName: true, phone: true },
        take: 5,
        orderBy: { updatedAt: 'desc' },
      }),

      // Appointments
      prisma.appointment.findMany({
        where: isAppointmentKeyword ? { hospitalId } : { hospitalId, AND: appointmentTokenWhere },
        select: {
          id: true,
          appointmentNo: true,
          scheduledDate: true,
          scheduledTime: true,
          status: true,
          patient: { select: { firstName: true, lastName: true } },
          doctor: { select: { firstName: true, lastName: true } },
        },
        take: 5,
        orderBy: { scheduledDate: 'desc' },
      }),

      // Invoices
      prisma.invoice.findMany({
        where: isInvoiceKeyword ? { hospitalId } : { hospitalId, AND: invoiceTokenWhere },
        select: {
          id: true,
          invoiceNo: true,
          totalAmount: true,
          status: true,
          patient: { select: { firstName: true, lastName: true } },
        },
        take: 5,
        orderBy: { createdAt: 'desc' },
      }),

      // Staff
      prisma.staff.findMany({
        where: isStaffKeyword
          ? { hospitalId, isActive: true }
          : { hospitalId, isActive: true, AND: staffTokenWhere },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          specialization: true,
          employeeId: true,
          user: { select: { role: true } },
        },
        take: 5,
        orderBy: { updatedAt: 'desc' },
      }),

      // Treatments
      prisma.treatment.findMany({
        where: isTreatmentKeyword ? { hospitalId } : { hospitalId, AND: treatmentTokenWhere },
        select: {
          id: true,
          treatmentNo: true,
          status: true,
          patient: { select: { firstName: true, lastName: true } },
          procedure: { select: { name: true } },
        },
        take: 5,
        orderBy: { createdAt: 'desc' },
      }),
    ])

    // Map to uniform search result shape
    const result = {
      patients: patients.map((p): SearchResult => ({
        id: p.id,
        label: `${p.firstName} ${p.lastName}`,
        sublabel: `${p.patientId} · ${p.phone}`,
        href: `/patients/${p.id}`,
      })),
      appointments: appointments.map((a): SearchResult => ({
        id: a.id,
        label: `${a.appointmentNo} — ${a.patient.firstName} ${a.patient.lastName}`,
        sublabel: `${new Date(a.scheduledDate).toLocaleDateString('en-IN')} ${a.scheduledTime} · Dr. ${a.doctor.firstName} ${a.doctor.lastName} · ${a.status}`,
        href: `/appointments/${a.id}`,
      })),
      invoices: invoices.map((inv): SearchResult => ({
        id: inv.id,
        label: `${inv.invoiceNo} — ${inv.patient.firstName} ${inv.patient.lastName}`,
        sublabel: `₹${Number(inv.totalAmount).toLocaleString('en-IN')} · ${inv.status}`,
        href: `/billing/invoices/${inv.id}`,
      })),
      staff: staff.map((s): SearchResult => ({
        id: s.id,
        label: `${s.firstName} ${s.lastName}`,
        sublabel: `${s.employeeId || ''} · ${s.specialization || s.user?.role || ''}`,
        href: `/staff/${s.id}`,
      })),
      treatments: treatments.map((t): SearchResult => ({
        id: t.id,
        label: `${t.treatmentNo} — ${t.patient.firstName} ${t.patient.lastName}`,
        sublabel: `${t.procedure?.name || '—'} · ${t.status}`,
        href: `/treatments/${t.id}`,
      })),
    }

    return NextResponse.json(result)
  } catch (err) {
    logger.error({ err }, 'Global search error:')
    return NextResponse.json({ error: await translateError('Search failed') }, { status: 500 })
  }
}
