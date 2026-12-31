'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Users,
  Calendar,
  Receipt,
  TrendingUp,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight,
  Package,
} from 'lucide-react'
import Link from 'next/link'
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { InsightsPanel } from '@/components/ai/insights-panel'
import { CHART_COLORS } from '@/lib/chart-theme'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { formatTime } from '@/lib/appointment-utils'
import { AnimatedNumber, StaggerItem, prefersReducedMotion } from '@/components/ui/motion'
import { DashboardSkeleton } from '@/components/ui/page-skeleton'

interface DashboardStats {
  overview: {
    totalPatients: number
    newPatientsThisMonth: number
    patientGrowth: number
    todayAppointments: number
    thisMonthAppointments: number
    appointmentGrowth: number
    pendingAppointments: number
    pendingAppointmentsToday: number
    completedAppointmentsToday: number
    thisMonthRevenue: number
    todayRevenue: number
    revenueGrowth: number
    pendingPayments: number
    totalRevenue: number
  }
  charts: {
    last7DaysRevenue: Array<{ date: string; revenue: number }>
    last6MonthsRevenue: Array<{ month: string; revenue: number }>
    appointmentsByStatus: Array<{ status: string; count: number }>
    topProcedures: Array<{ name: string; count: number; revenue: number }>
  }
  recentActivity: {
    upcomingAppointments: Array<{
      id: string
      patientName: string
      doctorName: string
      date: string
      time: string
      type: string
      status: string
    }>
    lowStockItems: Array<{
      id: string
      name: string
      currentStock: number
      minimumStock: number
      unit: string
    }>
  }
}

export default function DashboardPage() {
  const t = useTranslations('dashboard')
  const tStatus = useTranslations('appointments.status')
  const {
    formatCurrency: fmtCurrency,
    formatNumber,
    formatDate,
    currencySymbol,
  } = useClinicFormatters()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchDashboardStats()
  }, [])

  const fetchDashboardStats = async () => {
    try {
      setLoading(true)
      const response = await fetch('/api/dashboard/stats')

      if (!response.ok) {
        throw new Error(t('failedSubtitle'))
      }

      const data = await response.json()
      setStats(data.data)
    } catch (err: any) {
      console.error('Error fetching dashboard stats:', err)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const formatCurrency = (amount: number) => fmtCurrency(amount, { maximumFractionDigits: 0 })

  const getGrowthIcon = (growth: number) => {
    if (growth > 0) return <ArrowUpRight className="h-4 w-4 text-success" />
    if (growth < 0) return <ArrowDownRight className="h-4 w-4 text-danger" />
    return null
  }

  const getGrowthColor = (growth: number) => {
    if (growth > 0) return 'text-success font-medium'
    if (growth < 0) return 'text-danger font-medium'
    return 'text-muted-foreground'
  }

  const chartsAnimate = !prefersReducedMotion()

  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground">{t('loadingSubtitle')}</p>
        </div>
        <DashboardSkeleton />
      </div>
    )
  }

  if (error || !stats) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="text-danger">{t('failedSubtitle')}</p>
        </div>
        <Card className="border-danger/30 bg-pastel-coral/40">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-danger">
              <AlertCircle className="h-5 w-5" />
              <p>{error || t('genericError')}</p>
            </div>
            <Button onClick={fetchDashboardStats} className="mt-4">
              {t('retry')}
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-dashboard-enter">
      {/* Welcome message */}
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground mt-0.5">{t('welcomeSubtitle')}</p>
      </div>

      {/* AI Insights */}
      <InsightsPanel />

      {/* Stats cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* Total Patients */}
        <StaggerItem index={0}>
          <Card className="h-full hover:shadow-md hover:border-primary/25">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t('totalPatients')}
              </CardTitle>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-mint text-primary">
                <Users className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={stats.overview.totalPatients} format={formatNumber} />
              </div>
              <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                {getGrowthIcon(stats.overview.patientGrowth)}
                <span className={getGrowthColor(stats.overview.patientGrowth)}>
                  {stats.overview.patientGrowth > 0 ? '+' : ''}
                  {stats.overview.patientGrowth.toFixed(1)}%
                </span>
                <span className="text-muted-foreground">{t('fromLastMonth')}</span>
              </div>
            </CardContent>
          </Card>
        </StaggerItem>

        {/* Today's Appointments */}
        <StaggerItem index={1}>
          <Card className="h-full hover:shadow-md hover:border-primary/25">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t('todayAppointments')}
              </CardTitle>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-blue text-info">
                <Calendar className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={stats.overview.todayAppointments} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('completedPending', {
                  completed: stats.overview.completedAppointmentsToday,
                  pending: stats.overview.pendingAppointmentsToday,
                })}
              </p>
            </CardContent>
          </Card>
        </StaggerItem>

        {/* This Month Revenue */}
        <StaggerItem index={2}>
          <Card className="h-full hover:shadow-md hover:border-primary/25">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t('thisMonthRevenue')}
              </CardTitle>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-amber text-warning">
                <TrendingUp className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={stats.overview.thisMonthRevenue} format={formatCurrency} />
              </div>
              <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                {getGrowthIcon(stats.overview.revenueGrowth)}
                <span className={getGrowthColor(stats.overview.revenueGrowth)}>
                  {stats.overview.revenueGrowth > 0 ? '+' : ''}
                  {stats.overview.revenueGrowth.toFixed(1)}%
                </span>
                <span className="text-muted-foreground">{t('fromLastMonth')}</span>
              </div>
            </CardContent>
          </Card>
        </StaggerItem>

        {/* Pending Payments */}
        <StaggerItem index={3}>
          <Card className="h-full hover:shadow-md hover:border-primary/25">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t('pendingPayments')}
              </CardTitle>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-coral text-danger">
                <Receipt className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={stats.overview.pendingPayments} format={formatCurrency} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{t('outstandingReceivables')}</p>
            </CardContent>
          </Card>
        </StaggerItem>
      </div>

      {/* Charts and Activity */}
      <div className="grid gap-4 lg:grid-cols-7">
        {/* Revenue Chart */}
        <StaggerItem index={4} className="lg:col-span-4">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('revenueOverview')}</CardTitle>
              <CardDescription>{t('last7Days')}</CardDescription>
            </CardHeader>
            <CardContent className="pl-2">
              {stats.charts.last7DaysRevenue && stats.charts.last7DaysRevenue.length > 0 ? (
                <ResponsiveContainer width="100%" height={300} debounce={180}>
                  <LineChart
                    data={stats.charts.last7DaysRevenue.map((item: any) => ({
                      date: formatDate(item.date, {
                        year: undefined,
                        day: '2-digit',
                        month: 'short',
                      }),
                      revenue: Number(item.revenue),
                    }))}
                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip
                      formatter={(value) =>
                        typeof value === 'number' ? formatCurrency(value) : ''
                      }
                      labelStyle={{ color: 'inherit' }}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="revenue"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                      activeDot={{ r: 8 }}
                      name={t('revenue')}
                      isAnimationActive={chartsAnimate}
                      animationDuration={550}
                      animationEasing="ease-out"
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-muted-foreground text-center py-8">{t('noRevenueData')}</p>
              )}
            </CardContent>
          </Card>
        </StaggerItem>

        {/* Upcoming Appointments */}
        <StaggerItem index={5} className="lg:col-span-3">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('upcomingAppointments')}</CardTitle>
              <CardDescription>{t('next5')}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {stats.recentActivity.upcomingAppointments &&
                stats.recentActivity.upcomingAppointments.length > 0 ? (
                  stats.recentActivity.upcomingAppointments.map((apt, idx) => (
                    <div
                      key={apt.id}
                      style={{ '--stagger-index': idx } as React.CSSProperties}
                      className="stagger-item flex items-start gap-3 text-sm rounded-lg p-2 -mx-2 transition-colors duration-150 hover:bg-accent/40"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pastel-mint text-primary">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div className="flex-1 space-y-0.5 min-w-0">
                        <p className="font-medium truncate">{apt.patientName}</p>
                        <p className="text-muted-foreground text-xs truncate">
                          {formatDate(apt.date)}, {formatTime(apt.time)} • {apt.doctorName}
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground text-center py-8">{t('noUpcoming')}</p>
                )}
              </div>
              <Link href="/appointments">
                <Button variant="outline" className="w-full mt-4">
                  {t('viewAllAppointments')}
                </Button>
              </Link>
            </CardContent>
          </Card>
        </StaggerItem>
      </div>

      {/* Appointment Status Chart */}
      <div className="grid gap-4 md:grid-cols-2">
        <StaggerItem index={6}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('appointmentsByStatus')}</CardTitle>
              <CardDescription>{t('thisMonthDistribution')}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.charts.appointmentsByStatus && stats.charts.appointmentsByStatus.length > 0 ? (
                <ResponsiveContainer width="100%" height={300} debounce={180}>
                  <PieChart>
                    <Pie
                      data={stats.charts.appointmentsByStatus.map((item: any) => ({
                        name: tStatus.has(item.status) ? tStatus(item.status) : item.status,
                        value: item.count,
                      }))}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) =>
                        `${name}: ${percent ? (percent * 100).toFixed(0) : 0}%`
                      }
                      outerRadius={80}
                      fill="hsl(var(--chart-1))"
                      dataKey="value"
                      isAnimationActive={chartsAnimate}
                      animationDuration={550}
                      animationEasing="ease-out"
                    >
                      {stats.charts.appointmentsByStatus.map((_: unknown, index: number) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={CHART_COLORS[index % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-muted-foreground text-center py-8">{t('noAppointmentData')}</p>
              )}
            </CardContent>
          </Card>
        </StaggerItem>

        {/* Monthly Revenue Trend */}
        <StaggerItem index={7}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('monthlyRevenueTrend')}</CardTitle>
              <CardDescription>{t('last6Months')}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.charts.last6MonthsRevenue && stats.charts.last6MonthsRevenue.length > 0 ? (
                <ResponsiveContainer width="100%" height={300} debounce={180}>
                  <BarChart
                    data={stats.charts.last6MonthsRevenue.map((item: any) => ({
                      month: item.month,
                      revenue: Number(item.revenue),
                    }))}
                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip
                      formatter={(value) =>
                        typeof value === 'number' ? formatCurrency(value) : ''
                      }
                    />
                    <Legend />
                    <Bar
                      dataKey="revenue"
                      fill="hsl(var(--primary))"
                      name={t('revenue')}
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={chartsAnimate}
                      animationDuration={550}
                      animationEasing="ease-out"
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-muted-foreground text-center py-8">{t('noRevenueData')}</p>
              )}
            </CardContent>
          </Card>
        </StaggerItem>
      </div>

      {/* Bottom Row */}
      <div className="grid gap-4 lg:grid-cols-7">
        {/* Top Procedures */}
        <Card className="lg:col-span-4 animate-fade-up">
          <CardHeader>
            <CardTitle>{t('topProcedures')}</CardTitle>
            <CardDescription>{t('mostCommon')}</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.charts.topProcedures && stats.charts.topProcedures.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart
                  data={stats.charts.topProcedures.map((proc: any) => ({
                    name: proc.name.length > 20 ? proc.name.substring(0, 20) + '...' : proc.name,
                    count: Number(proc.count),
                    revenue: Number(proc.revenue),
                  }))}
                  margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis yAxisId="left" orientation="left" stroke="hsl(var(--chart-1))" />
                  <YAxis yAxisId="right" orientation="right" stroke="hsl(var(--chart-2))" />
                  <Tooltip
                    formatter={(value, _name, item) => {
                      if (typeof value !== 'number') return ''
                      // Match on dataKey, not name: the <Bar> sets a display
                      // name ("Revenue (₹)"), and that is what recharts passes
                      // as `name`, so comparing it to 'revenue' never matched.
                      if (item?.dataKey === 'revenue') return formatCurrency(value)
                      return value
                    }}
                  />
                  <Legend />
                  <Bar
                    yAxisId="left"
                    dataKey="count"
                    fill="hsl(var(--chart-1))"
                    name={t('count')}
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={chartsAnimate}
                    animationDuration={550}
                    animationEasing="ease-out"
                  />
                  <Bar
                    yAxisId="right"
                    dataKey="revenue"
                    fill="hsl(var(--chart-2))"
                    name={t('revenueWithCurrency', { currency: currencySymbol })}
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={chartsAnimate}
                    animationDuration={550}
                    animationEasing="ease-out"
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-muted-foreground text-center py-8">{t('noProcedureData')}</p>
            )}
          </CardContent>
        </Card>

        {/* Low Stock Alerts */}
        <Card className="lg:col-span-3 animate-fade-up">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              {t('lowStockAlerts')}
            </CardTitle>
            <CardDescription>{t('belowMinimum')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.recentActivity.lowStockItems &&
              stats.recentActivity.lowStockItems.length > 0 ? (
                stats.recentActivity.lowStockItems.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{ '--stagger-index': idx } as React.CSSProperties}
                    className="stagger-item flex items-center justify-between text-sm rounded-lg p-2 -mx-2 transition-colors duration-150 hover:bg-accent/40"
                  >
                    <div className="flex-1 min-w-0 pr-2">
                      <p className="font-medium truncate">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {t('minStock', { min: item.minimumStock, unit: item.unit })}
                      </p>
                    </div>
                    <div className="rounded-full bg-pastel-coral px-2.5 py-0.5 text-xs text-danger font-semibold tabular-nums shrink-0">
                      {item.currentStock} {item.unit}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground text-center py-8">{t('allInStock')}</p>
              )}
            </div>
            <Link href="/inventory">
              <Button variant="outline" className="w-full mt-4">
                {t('viewInventory')}
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle>{t('quickActions')}</CardTitle>
          <CardDescription>{t('commonTasks')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/patients/new"
            className="group flex items-center gap-4 rounded-xl border border-border/90 bg-card p-4 transition-all duration-150 hover:bg-accent/45 hover:border-primary/25 hover:shadow-xs"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-mint text-primary transition-transform duration-150 group-hover:scale-105">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium">{t('addPatient')}</p>
              <p className="text-sm text-muted-foreground">{t('registerNew')}</p>
            </div>
          </Link>
          <Link
            href="/appointments/new"
            className="group flex items-center gap-4 rounded-xl border border-border/90 bg-card p-4 transition-all duration-150 hover:bg-accent/45 hover:border-primary/25 hover:shadow-xs"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-blue text-info transition-transform duration-150 group-hover:scale-105">
              <Calendar className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium">{t('bookAppointment')}</p>
              <p className="text-sm text-muted-foreground">{t('scheduleVisit')}</p>
            </div>
          </Link>
          <Link
            href="/billing"
            className="group flex items-center gap-4 rounded-xl border border-border/90 bg-card p-4 transition-all duration-150 hover:bg-accent/45 hover:border-primary/25 hover:shadow-xs"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-amber text-warning transition-transform duration-150 group-hover:scale-105">
              <Receipt className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium">{t('createInvoice')}</p>
              <p className="text-sm text-muted-foreground">{t('billPatient')}</p>
            </div>
          </Link>
          <Link
            href="/reports"
            className="group flex items-center gap-4 rounded-xl border border-border/90 bg-card p-4 transition-all duration-150 hover:bg-accent/45 hover:border-primary/25 hover:shadow-xs"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-lavender text-primary transition-transform duration-150 group-hover:scale-105">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium">{t('viewReports')}</p>
              <p className="text-sm text-muted-foreground">{t('analytics')}</p>
            </div>
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
