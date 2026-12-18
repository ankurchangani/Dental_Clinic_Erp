'use client'

import { useState, useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { gsap, useGSAP, prefersReducedMotion } from '@/lib/gsap'
import { AnimatedNumber } from '@/components/ui/motion'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import {
  Video,
  Play,
  CheckCircle,
  XCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  CalendarClock,
} from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'

interface Consultation {
  id: string
  status: string
  scheduledAt: string
  startedAt: string | null
  endedAt: string | null
  duration: number | null
  patient: {
    id: string
    patientId: string
    firstName: string
    lastName: string
    phone: string
  }
  doctor: {
    id: string
    firstName: string
    lastName: string
    specialization: string | null
  }
  appointment: {
    id: string
    appointmentNo: string
  } | null
}

interface Summary {
  scheduled: number
  inProgress: number
  completed: number
  cancelled: number
}

export default function VideoConsultationsPage() {
  const t = useTranslations('video.list')
  const { formatDate, formatTime } = useClinicFormatters()
  const { toast } = useToast()
  const [consultations, setConsultations] = useState<Consultation[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [summary, setSummary] = useState<Summary>({
    scheduled: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0,
  })
  const containerRef = useRef<HTMLDivElement>(null)
  const prevFilterRef = useRef(statusFilter)

  const { contextSafe } = useGSAP(
    () => {
      if (prefersReducedMotion()) return

      const tl = gsap.timeline({
        defaults: { clearProps: 'transform,opacity' },
      })

      tl.from('.vc-heading', {
        y: 12,
        opacity: 0,
        duration: 0.6,
        ease: 'power3.out',
      })
        .from(
          '.vc-subtitle',
          {
            y: 10,
            opacity: 0,
            duration: 0.5,
            ease: 'power3.out',
          },
          0.1
        )
        .from(
          '.vc-stat-card',
          {
            y: 14,
            opacity: 0,
            duration: 0.55,
            stagger: 0.1,
            ease: 'power3.out',
          },
          0.15
        )
        .from(
          '.vc-filters',
          {
            y: 10,
            opacity: 0,
            duration: 0.4,
            ease: 'power3.out',
          },
          0.28
        )
        .from(
          '.vc-table-card',
          {
            y: 12,
            opacity: 0,
            duration: 0.5,
            ease: 'power3.out',
          },
          0.35
        )
    },
    { scope: containerRef }
  )

  useGSAP(
    () => {
      if (prevFilterRef.current === statusFilter) return
      prevFilterRef.current = statusFilter
      if (prefersReducedMotion()) return

      const activeBtn = containerRef.current?.querySelector(`[data-filter-value="${statusFilter}"]`)
      if (!activeBtn) return

      gsap.fromTo(
        activeBtn,
        { scale: 0.96, opacity: 0.85 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.25,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          overwrite: 'auto',
        }
      )
    },
    { scope: containerRef, dependencies: [statusFilter] }
  )

  useGSAP(
    () => {
      if (loading || prefersReducedMotion()) return

      if (consultations.length > 0 && containerRef.current?.querySelector('.vc-row')) {
        gsap.fromTo(
          '.vc-row',
          { y: 10, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.35,
            stagger: 0.05,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            overwrite: 'auto',
          }
        )
      } else if (
        consultations.length === 0 &&
        containerRef.current?.querySelector('.vc-empty-state')
      ) {
        gsap.fromTo(
          '.vc-empty-state',
          { y: 10, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.45,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            overwrite: 'auto',
          }
        )
      }
    },
    { scope: containerRef, dependencies: [loading, consultations] }
  )

  const handleCardEnter = contextSafe((e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion()) return
    gsap.to(e.currentTarget, {
      y: -4,
      duration: 0.25,
      ease: 'power2.out',
      overwrite: 'auto',
    })
  })

  const handleCardLeave = contextSafe((e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion()) return
    gsap.to(e.currentTarget, {
      y: 0,
      duration: 0.25,
      ease: 'power2.out',
      overwrite: 'auto',
    })
  })

  useEffect(() => {
    fetchConsultations()
  }, [page, statusFilter])

  const fetchConsultations = async () => {
    try {
      setLoading(true)
      const params = new URLSearchParams({ page: String(page), limit: '20' })
      if (statusFilter) params.set('status', statusFilter)

      const res = await fetch(`/api/video/consultations?${params}`)
      if (!res.ok) throw new Error('Failed to fetch')
      const data = await res.json()
      setConsultations(data.consultations)
      setTotalPages(data.totalPages)
      setSummary(data.summary)
    } catch {
      toast({ variant: 'destructive', title: t('loadFailed') })
    } finally {
      setLoading(false)
    }
  }

  const statusBadge = (status: string) => {
    const label = t.has(`badge.${status}`) ? t(`badge.${status}`) : status
    switch (status) {
      case 'SCHEDULED':
        return (
          <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100 transition-colors duration-200">
            {label}
          </Badge>
        )
      case 'IN_PROGRESS':
        return (
          <Badge className="bg-green-100 text-green-700 hover:bg-green-100 animate-pulse transition-colors duration-200">
            {label}
          </Badge>
        )
      case 'COMPLETED':
        return (
          <Badge className="bg-muted text-muted-foreground hover:bg-muted transition-colors duration-200">
            {label}
          </Badge>
        )
      case 'CANCELLED':
        return (
          <Badge className="bg-red-100 text-red-700 hover:bg-red-100 transition-colors duration-200">
            {label}
          </Badge>
        )
      case 'NO_SHOW':
        return (
          <Badge className="bg-orange-100 text-orange-700 hover:bg-orange-100 transition-colors duration-200">
            {label}
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="transition-colors duration-200">
            {label}
          </Badge>
        )
    }
  }

  return (
    <div ref={containerRef} className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="vc-heading text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="vc-subtitle text-muted-foreground">{t('subtitle')}</p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          className="vc-stat-card hover:border-primary/40"
          onMouseEnter={handleCardEnter}
          onMouseLeave={handleCardLeave}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('summaryScheduled')}</CardTitle>
            <CalendarClock className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold">
                <AnimatedNumber value={summary.scheduled} />
              </div>
            )}
          </CardContent>
        </Card>
        <Card
          className="vc-stat-card hover:border-primary/40"
          onMouseEnter={handleCardEnter}
          onMouseLeave={handleCardLeave}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('summaryInProgress')}</CardTitle>
            <Play className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold text-green-600">
                <AnimatedNumber value={summary.inProgress} />
              </div>
            )}
          </CardContent>
        </Card>
        <Card
          className="vc-stat-card hover:border-primary/40"
          onMouseEnter={handleCardEnter}
          onMouseLeave={handleCardLeave}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('summaryCompleted')}</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold">
                <AnimatedNumber value={summary.completed} />
              </div>
            )}
          </CardContent>
        </Card>
        <Card
          className="vc-stat-card hover:border-primary/40"
          onMouseEnter={handleCardEnter}
          onMouseLeave={handleCardLeave}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('summaryCancelled')}</CardTitle>
            <XCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold text-red-600">
                <AnimatedNumber value={summary.cancelled} />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Status Filters */}
      <div className="vc-filters flex flex-wrap gap-2">
        {[
          { value: '', label: t('filterAll') },
          { value: 'SCHEDULED', label: t('badge.SCHEDULED') },
          { value: 'IN_PROGRESS', label: t('badge.IN_PROGRESS') },
          { value: 'COMPLETED', label: t('badge.COMPLETED') },
          { value: 'CANCELLED', label: t('badge.CANCELLED') },
          { value: 'NO_SHOW', label: t('badge.NO_SHOW') },
        ].map((f) => (
          <Button
            key={f.value}
            data-filter-value={f.value}
            variant={statusFilter === f.value ? 'default' : 'outline'}
            size="sm"
            className={cn(
              'transition-colors duration-200',
              statusFilter === f.value && 'shadow-xs'
            )}
            onClick={() => {
              setStatusFilter(f.value)
              setPage(1)
            }}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {/* Consultations Table */}
      <Card className="vc-table-card">
        <CardContent className="p-0 overflow-x-auto">
          <Table className="min-w-[800px]">
            <TableHeader>
              <TableRow>
                <TableHead>{t('colPatient')}</TableHead>
                <TableHead>{t('colDoctor')}</TableHead>
                <TableHead>{t('colAppointment')}</TableHead>
                <TableHead>{t('colScheduled')}</TableHead>
                <TableHead>{t('colDuration')}</TableHead>
                <TableHead>{t('colStatus')}</TableHead>
                <TableHead className="w-[100px]">{t('colActions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 7 }).map((_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : consultations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    <div className="vc-empty-state">{t('noConsultations')}</div>
                  </TableCell>
                </TableRow>
              ) : (
                consultations.map((c) => (
                  <TableRow key={c.id} className="vc-row">
                    <TableCell>
                      <div>
                        <div className="font-medium">
                          {c.patient.firstName} {c.patient.lastName}
                        </div>
                        <div className="text-xs text-muted-foreground">{c.patient.patientId}</div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <div className="font-medium">
                          {t('doctorPrefix', {
                            name: `${c.doctor.firstName} ${c.doctor.lastName}`,
                          })}
                        </div>
                        {c.doctor.specialization && (
                          <div className="text-xs text-muted-foreground">
                            {c.doctor.specialization}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {c.appointment ? (
                        <Link
                          href={`/appointments/${c.appointment.id}`}
                          className="text-blue-600 hover:underline text-sm"
                        >
                          {c.appointment.appointmentNo}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground text-sm">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {formatDate(c.scheduledAt)}
                      <div className="text-xs text-muted-foreground">
                        {formatTime(c.scheduledAt)}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {c.duration != null ? t('durationMin', { min: c.duration }) : '—'}
                    </TableCell>
                    <TableCell>{statusBadge(c.status)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {(c.status === 'SCHEDULED' || c.status === 'IN_PROGRESS') && (
                          <Button asChild variant="ghost" size="sm" className="text-green-600">
                            <Link href={`/video/${c.id}`}>
                              <Video className="h-4 w-4" />
                            </Link>
                          </Button>
                        )}
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/video/${c.id}`}>
                            <Eye className="h-4 w-4" />
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm text-muted-foreground">{t('pageOf', { page, totalPages })}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={page === totalPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  )
}
