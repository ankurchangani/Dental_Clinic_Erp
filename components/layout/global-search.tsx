'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { gsap, useGSAP, prefersReducedMotion } from '@/lib/gsap'
import { cn } from '@/lib/utils'
import {
  Search,
  Users,
  Calendar,
  Receipt,
  UserCog,
  Stethoscope,
  Loader2,
  ArrowRight,
  Clock,
  Sparkles,
  X,
} from 'lucide-react'
import * as VisuallyHidden from '@radix-ui/react-visually-hidden'

interface SearchResult {
  id: string
  label: string
  sublabel: string
  href: string
}

interface SearchResults {
  patients: SearchResult[]
  appointments: SearchResult[]
  invoices: SearchResult[]
  staff: SearchResult[]
  treatments: SearchResult[]
}

interface RecentSearch {
  query: string
  label: string
  href?: string
}

const RECENT_STORAGE_KEY = 'dental-erp-recent-searches'

const CATEGORIES = [
  { key: 'patients' as const, label: 'Patients', badge: 'Patient', icon: Users },
  { key: 'appointments' as const, label: 'Appointments', badge: 'Appointment', icon: Calendar },
  { key: 'invoices' as const, label: 'Invoices', badge: 'Invoice', icon: Receipt },
  { key: 'staff' as const, label: 'Staff', badge: 'Doctor / Staff', icon: UserCog },
  { key: 'treatments' as const, label: 'Treatments', badge: 'Treatment', icon: Stethoscope },
]

const MODULE_SUGGESTIONS = [
  {
    keyword: 'patient',
    query: 'patient',
    title: 'Patients Directory',
    href: '/patients',
    keywords: ['patient', 'patients', 'pat', 'register', 'record'],
    icon: Users,
  },
  {
    keyword: 'appointment',
    query: 'appointment',
    title: 'Appointments & Schedule',
    href: '/appointments',
    keywords: ['appointment', 'appointments', 'schedule', 'apt', 'book', 'slot'],
    icon: Calendar,
  },
  {
    keyword: 'invoice',
    query: 'invoice',
    title: 'Invoices & Billing',
    href: '/billing/invoices',
    keywords: ['invoice', 'invoices', 'bill', 'billing', 'payment', 'inv'],
    icon: Receipt,
  },
  {
    keyword: 'doctor',
    query: 'doctor',
    title: 'Doctors & Staff',
    href: '/staff',
    keywords: ['doctor', 'doctors', 'staff', 'dr', 'dentist'],
    icon: UserCog,
  },
  {
    keyword: 'treatment',
    query: 'treatment',
    title: 'Treatments & Plans',
    href: '/treatments',
    keywords: ['treatment', 'treatments', 'procedure', 'plan', 'trt'],
    icon: Stethoscope,
  },
]

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim()
  if (!trimmed || !text) return <>{text}</>

  const tokens = Array.from(
    new Set(
      trimmed
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
    )
  )
  if (tokens.length === 0) return <>{text}</>

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')
  const parts = text.split(regex)

  // Avoid wrapping when the entire string is a single exact token match so
  // element text queries keep a single matching DOM text container.
  if (parts.length <= 1 || (parts.length === 3 && parts[0] === '' && parts[2] === '')) {
    return <>{text}</>
  }

  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {parts.map((part, idx) =>
          tokens.some((tok) => tok.toLowerCase() === part.toLowerCase()) ? (
            <mark
              key={idx}
              className="rounded-xs bg-primary/15 px-0.5 font-semibold text-primary not-italic"
            >
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </span>
    </>
  )
}

export function GlobalSearch() {
  const t = useTranslations('layout.search')
  const tNav = useTranslations('nav')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([])

  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputWrapperRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogBodyRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requestIdRef = useRef(0)

  // Load recent searches safely on client after mount (no SSR mismatch)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          setRecentSearches(parsed.slice(0, 5))
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  const saveRecentSearch = useCallback((entry: RecentSearch) => {
    setRecentSearches((prev) => {
      const next = [
        entry,
        ...prev.filter((item) => item.label !== entry.label || item.href !== entry.href),
      ].slice(0, 5)
      try {
        window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }, [])

  const clearRecentSearches = () => {
    setRecentSearches([])
    try {
      window.localStorage.removeItem(RECENT_STORAGE_KEY)
    } catch {
      // ignore storage errors
    }
  }

  // Flatten results into a single ordered list for keyboard navigation
  const flatResults = useMemo(
    () =>
      results
        ? CATEGORIES.flatMap((cat) =>
            (results[cat.key] || []).map((r) => ({ ...r, category: cat.key, badge: cat.badge }))
          )
        : [],
    [results]
  )

  const matchingSuggestions = useMemo(() => {
    const qLower = query.trim().toLowerCase()
    if (!qLower) return MODULE_SUGGESTIONS
    return MODULE_SUGGESTIONS.filter((s) =>
      s.keywords.some((k) => k.includes(qLower) || qLower.includes(k))
    )
  }, [query])

  // Keyboard shortcut: "/" to open search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !open &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target as HTMLElement)?.isContentEditable
      ) {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open])

  // Focus input when dialog opens, reset cleanly on close
  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 0)
      return () => clearTimeout(timer)
    }
    requestIdRef.current += 1
    if (debounceRef.current) clearTimeout(debounceRef.current)
    setQuery('')
    setResults(null)
    setLoading(false)
    setActiveIndex(-1)
  }, [open])

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  // GSAP context for focus & dropdown animations
  const { contextSafe } = useGSAP({ scope: triggerRef })

  useGSAP(
    () => {
      if (!open || !dialogBodyRef.current || prefersReducedMotion()) return

      const panel = dialogBodyRef.current.querySelector('.gs-results-panel')
      if (panel) {
        gsap.fromTo(
          panel,
          { y: 8, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.24,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            overwrite: 'auto',
          }
        )
      }

      const items = dialogBodyRef.current.querySelectorAll('.gs-result-item')
      if (items.length > 0) {
        gsap.fromTo(
          items,
          { y: 6, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.2,
            stagger: 0.025,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            overwrite: 'auto',
          }
        )
      }
    },
    { dependencies: [open, loading, results] }
  )

  // Scroll highlighted item into view on keyboard navigation
  useEffect(() => {
    if (activeIndex >= 0) {
      itemRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [activeIndex])

  const handleTriggerFocus = contextSafe((target: HTMLElement) => {
    if (prefersReducedMotion()) return
    gsap.to(target, {
      scale: 1.015,
      boxShadow: '0 0 0 3px rgba(18, 184, 240, 0.14)',
      duration: 0.2,
      ease: 'power2.out',
      overwrite: 'auto',
    })
  })

  const handleTriggerBlur = contextSafe((target: HTMLElement) => {
    if (prefersReducedMotion()) return
    gsap.to(target, {
      scale: 1,
      boxShadow: 'none',
      duration: 0.2,
      ease: 'power2.inOut',
      overwrite: 'auto',
      clearProps: 'transform,boxShadow',
    })
  })

  const handleInputFocus = contextSafe((target: HTMLElement | null) => {
    if (prefersReducedMotion() || !target) return
    gsap.to(target, {
      boxShadow: 'inset 0 -2px 0 0 rgba(18, 184, 240, 0.45)',
      duration: 0.2,
      ease: 'power2.out',
      overwrite: 'auto',
    })
  })

  const handleInputBlur = contextSafe((target: HTMLElement | null) => {
    if (prefersReducedMotion() || !target) return
    gsap.to(target, {
      boxShadow: 'none',
      duration: 0.2,
      ease: 'power2.inOut',
      overwrite: 'auto',
      clearProps: 'boxShadow',
    })
  })

  // Debounced real-time search with stale request cancellation
  const search = useCallback(async (q: string) => {
    const trimmed = q.trim()
    if (trimmed.length < 2) {
      requestIdRef.current += 1
      setResults(null)
      setLoading(false)
      return
    }

    const reqId = ++requestIdRef.current
    setLoading(true)
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`)
      if (reqId !== requestIdRef.current) return
      if (res.ok) {
        const data = await res.json()
        if (reqId === requestIdRef.current) {
          setResults(data)
        }
      }
    } catch {
      // silently fail
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }, [])

  const handleQueryChange = (value: string) => {
    setQuery(value)
    setActiveIndex(-1)
    if (debounceRef.current) clearTimeout(debounceRef.current)

    if (value.trim().length >= 2) {
      setLoading(true)
      debounceRef.current = setTimeout(() => search(value), 280)
    } else {
      requestIdRef.current += 1
      setResults(null)
      setLoading(false)
    }
  }

  const runSuggestionSearch = (suggestionQuery: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    setQuery(suggestionQuery)
    setActiveIndex(-1)
    void search(suggestionQuery)
    inputRef.current?.focus()
  }

  const navigateTo = (href: string, label?: string) => {
    if (label && query.trim().length >= 2) {
      saveRecentSearch({ query: query.trim(), label, href })
    }
    setOpen(false)
    router.push(href)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, flatResults.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, -1))
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatResults[activeIndex]) {
      e.preventDefault()
      navigateTo(flatResults[activeIndex].href, flatResults[activeIndex].label)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  const totalResults = flatResults.length
  const trimmedQuery = query.trim()
  const hasSearched = trimmedQuery.length >= 2 && !loading && results !== null

  return (
    <>
      {/* Trigger — renders in header */}
      <div className="flex-1 min-w-0">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen(true)}
          onFocus={(e) => handleTriggerFocus(e.currentTarget)}
          onBlur={(e) => handleTriggerBlur(e.currentTarget)}
          aria-label={t('trigger')}
          className="hidden sm:flex items-center w-full max-w-xs md:max-w-sm lg:max-w-md gap-2 rounded-md border border-input bg-muted/50 px-3 py-2 text-sm text-muted-foreground transition-[color,background-color,border-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:bg-muted hover:border-primary/40 hover:shadow-xs active:scale-[0.98] focus-visible:outline-hidden focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="flex-1 text-left truncate">{t('trigger')}</span>
          <kbd className="pointer-events-none hidden md:inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
            /
          </kbd>
        </button>
        {/* Mobile: compact responsive search box */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('dialogTitle')}
          className="flex sm:hidden items-center w-full min-w-0 max-w-[200px] gap-1.5 rounded-md border border-input bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground transition-[color,background-color,border-color,transform] duration-200 hover:bg-accent hover:text-foreground active:scale-[0.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{t('trigger')}</span>
        </button>
      </div>

      {/* Search Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex flex-col w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] max-w-2xl max-h-[85dvh] sm:max-h-[75dvh] p-0 gap-0 overflow-hidden top-3 sm:top-[14%] translate-y-0 mx-auto">
          <VisuallyHidden.Root>
            <DialogTitle>{t('dialogTitle')}</DialogTitle>
          </VisuallyHidden.Root>

          {/* Search Input */}
          <div
            ref={inputWrapperRef}
            className="flex items-center gap-2.5 sm:gap-3 border-b px-3 sm:px-4 py-2.5 sm:py-3 shrink-0 transition-[background-color,border-color] duration-200 focus-within:bg-muted/30"
          >
            <Search className="h-4 w-4 sm:h-5 sm:w-5 text-primary/80 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded={open}
              aria-controls="global-search-listbox"
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 ? `global-search-option-${activeIndex}` : undefined
              }
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onFocus={(e) => handleInputFocus(e.currentTarget.parentElement)}
              onBlur={(e) => handleInputBlur(e.currentTarget.parentElement)}
              placeholder={t('placeholder')}
              className="flex-1 min-w-0 bg-transparent text-base sm:text-sm outline-hidden placeholder:text-muted-foreground"
              autoComplete="off"
              spellCheck={false}
            />
            {loading && (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-primary shrink-0" />
            )}
            {query.length > 0 && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  handleQueryChange('')
                  inputRef.current?.focus()
                }}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Results & Conditional States */}
          <div
            ref={dialogBodyRef}
            id="global-search-listbox"
            role="listbox"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
          >
            {/* Empty / Short query state: Hint + Recent Searches + Quick Suggestions */}
            {trimmedQuery.length < 2 && (
              <div className="gs-results-panel p-3 sm:p-4 space-y-4">
                <p className="text-center text-xs sm:text-sm text-muted-foreground">
                  {t('typeToSearch')}
                </p>

                {recentSearches.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        Recent searches
                      </span>
                      <button
                        type="button"
                        onClick={clearRecentSearches}
                        className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {recentSearches.map((recent) => (
                        <button
                          key={`${recent.query}-${recent.label}`}
                          type="button"
                          onClick={() =>
                            recent.href
                              ? navigateTo(recent.href, recent.label)
                              : runSuggestionSearch(recent.query)
                          }
                          className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-accent"
                        >
                          <Clock className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="truncate">{recent.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {matchingSuggestions.length > 0 && (
                  <div className="space-y-2">
                    <div className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-primary/80" />
                      Quick search suggestions
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {matchingSuggestions.map((s) => {
                        const Icon = s.icon
                        return (
                          <button
                            key={s.keyword}
                            type="button"
                            onClick={() => runSuggestionSearch(s.query)}
                            className="flex min-w-0 items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-accent/60"
                          >
                            <span className="flex min-w-0 items-center gap-2 font-medium">
                              <Icon className="h-3.5 w-3.5 text-primary/80 shrink-0" />
                              <span className="truncate">{s.title}</span>
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Loading skeletons */}
            {trimmedQuery.length >= 2 && loading && !results && (
              <div aria-live="polite" className="gs-results-panel p-3 sm:p-4 space-y-3">
                <div className="text-center text-xs text-muted-foreground">{t('searching')}</div>
                {[1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center gap-3 px-2 py-1.5">
                    <Skeleton className="h-8 w-8 rounded-md shrink-0" />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <Skeleton className="h-4 w-3/4 max-w-[12rem]" />
                      <Skeleton className="h-3 w-full max-w-[16rem]" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* No results */}
            {hasSearched && totalResults === 0 && (
              <div className="gs-results-panel p-6 text-center space-y-3">
                <div className="text-sm font-medium text-foreground">
                  {t('noResults', { query })}
                </div>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Check the spelling or try searching by partial patient name, doctor name, phone
                  number, appointment number, or invoice number.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {MODULE_SUGGESTIONS.slice(0, 3).map((s) => (
                    <button
                      key={s.keyword}
                      type="button"
                      onClick={() => navigateTo(s.href)}
                      className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-foreground"
                    >
                      Browse {s.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Grouped results */}
            {results && totalResults > 0 && (
              <div className="gs-results-panel py-2">
                {CATEGORIES.map((cat) => {
                  const items = results[cat.key]
                  if (!items || items.length === 0) return null
                  const Icon = cat.icon

                  return (
                    <div key={cat.key}>
                      <div className="px-4 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5 text-primary/80" />
                        {tNav(cat.label)}
                      </div>
                      {items.map((item) => {
                        const globalIdx = flatResults.findIndex(
                          (r) => r.id === item.id && r.category === cat.key
                        )
                        const isActive = globalIdx === activeIndex

                        return (
                          <button
                            key={`${cat.key}-${item.id}`}
                            ref={(el) => {
                              itemRefs.current[globalIdx] = el
                            }}
                            id={`global-search-option-${globalIdx}`}
                            role="option"
                            aria-selected={isActive}
                            type="button"
                            className={cn(
                              'gs-result-item w-full flex items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 text-left transition-colors duration-100',
                              isActive ? 'bg-accent' : 'hover:bg-accent/50'
                            )}
                            onClick={() => navigateTo(item.href, item.label)}
                            onMouseEnter={() => setActiveIndex(globalIdx)}
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium truncate">
                                  <HighlightMatch text={item.label} query={trimmedQuery} />
                                </span>
                                <Badge
                                  variant="outline"
                                  className="inline-flex shrink-0 text-[10px] px-1.5 py-0 font-normal text-muted-foreground"
                                >
                                  {cat.badge}
                                </Badge>
                              </div>
                              <div className="text-xs text-muted-foreground truncate">
                                <HighlightMatch text={item.sublabel} query={trimmedQuery} />
                              </div>
                            </div>
                            <ArrowRight
                              className={cn(
                                'h-4 w-4 text-primary shrink-0 transition-opacity',
                                isActive ? 'opacity-100' : 'opacity-0'
                              )}
                            />
                          </button>
                        )
                      })}
                    </div>
                  )
                })}

                {matchingSuggestions.length > 0 && trimmedQuery.length >= 2 && (
                  <div className="mt-2 border-t pt-2 px-4 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground mr-1">Go to:</span>
                    {matchingSuggestions.slice(0, 3).map((s) => (
                      <button
                        key={s.keyword}
                        type="button"
                        onClick={() => navigateTo(s.href)}
                        className="rounded-md border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-foreground"
                      >
                        {s.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          {results && totalResults > 0 && (
            <div className="border-t px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground shrink-0">
              <span>
                {totalResults !== 1
                  ? t('resultPlural', { count: totalResults })
                  : t('resultSingular', { count: totalResults })}
              </span>
              <span className="hidden sm:inline">
                <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">↑↓</kbd>{' '}
                {t('navigate')}
                <kbd className="ml-2 rounded border px-1 py-0.5 font-mono text-[10px]">↵</kbd>{' '}
                {t('open')}
                <kbd className="ml-2 rounded border px-1 py-0.5 font-mono text-[10px]">
                  esc
                </kbd>{' '}
                {t('close')}
              </span>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
