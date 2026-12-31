'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { useAI, type Insight } from './ai-provider'
import { cn } from '@/lib/utils'

const SEVERITY_STYLES: Record<string, string> = {
  INFO: 'bg-pastel-blue/70 border-info/25 text-foreground',
  WARNING: 'bg-pastel-amber/75 border-warning/25 text-foreground',
  CRITICAL: 'bg-pastel-coral/75 border-danger/25 text-foreground',
}

const SEVERITY_BADGE: Record<string, string> = {
  INFO: 'bg-pastel-blue text-info',
  WARNING: 'bg-pastel-amber text-warning',
  CRITICAL: 'bg-pastel-coral text-danger',
}

const CATEGORY_ICONS: Record<string, string> = {
  REVENUE: '💰',
  CLINICAL: '🏥',
  OPERATIONAL: '⚙️',
  PATIENT: '👤',
  STAFFING: '👥',
  INVENTORY: '📦',
}

function InsightCard({
  insight,
  onDismiss,
  index = 0,
}: {
  insight: Insight
  onDismiss: () => void
  index?: number
}) {
  const t = useTranslations('ai.insights')
  return (
    <div
      style={{ '--stagger-index': index } as React.CSSProperties}
      className={cn(
        'stagger-item rounded-lg border p-3 transition-shadow duration-150 hover:shadow-xs',
        SEVERITY_STYLES[insight.severity] || SEVERITY_STYLES.INFO
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 flex-1 min-w-0">
          <span className="text-lg shrink-0">{CATEGORY_ICONS[insight.category] || '📌'}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-semibold truncate">{insight.title}</h4>
              <span
                className={cn(
                  'text-xs rounded-full px-2 py-0.5',
                  SEVERITY_BADGE[insight.severity] || SEVERITY_BADGE.INFO
                )}
              >
                {t.has(`severity.${insight.severity}`)
                  ? t(`severity.${insight.severity}`)
                  : insight.severity}
              </span>
            </div>
            <p className="text-xs mt-0.5 leading-relaxed">{insight.description}</p>
          </div>
        </div>
        <button
          onClick={onDismiss}
          className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
          aria-label={t('dismiss')}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  )
}

/**
 * InsightsPanel — renders on the dashboard to show AI-generated insights.
 * Pass `maxItems` to limit how many are shown.
 */
export function InsightsPanel({ maxItems = 4 }: { maxItems?: number }) {
  const t = useTranslations('ai.insights')
  const { insights, insightsLoading, loadInsights, dismissInsight, generateInsights } = useAI()

  useEffect(() => {
    loadInsights()
  }, [loadInsights])

  const visible = insights.slice(0, maxItems)

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t('title')}</h3>
        <button
          onClick={generateInsights}
          className="text-xs text-muted-foreground hover:text-primary transition-colors"
        >
          {t('refresh')}
        </button>
      </div>

      {/* Loading */}
      {insightsLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-primary" />
          <span>{t('loading')}</span>
        </div>
      )}

      {/* Empty */}
      {!insightsLoading && visible.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('empty')}</p>
      )}

      {/* Insight cards */}
      {visible.map((insight, index) => (
        <InsightCard
          key={insight.id}
          insight={insight}
          index={index}
          onDismiss={() => dismissInsight(insight.id)}
        />
      ))}

      {/* More link */}
      {insights.length > maxItems && (
        <p className="text-xs text-muted-foreground">
          {insights.length - maxItems > 1
            ? t('morePlural', { count: insights.length - maxItems })
            : t('more', { count: insights.length - maxItems })}
        </p>
      )}
    </div>
  )
}
