'use client'

import React, { createContext, useContext, useState, useCallback, useRef } from 'react'
import { useTranslations } from 'next-intl'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface ChatMsg {
  id?: string
  role: 'user' | 'assistant'
  content: string
}

export interface ConversationSummary {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  _count?: { aiMessages: number }
}

export interface Suggestion {
  title: string
  description: string
  action: string
  urgency: 'normal' | 'warning' | 'critical'
}

export interface Insight {
  id: string
  category: string
  severity: string
  title: string
  description: string
  dismissed: boolean
  actionTaken: boolean
  createdAt: string
}

export interface CommandResult {
  intent: string
  summary?: string
  requiresApproval: boolean
  result: any
}

const ACTIVE_CONV_STORAGE_KEY = 'dentalerp_active_ai_conversation'

function saveActiveConvId(id: string | null) {
  if (typeof window === 'undefined') return
  try {
    if (id) window.sessionStorage.setItem(ACTIVE_CONV_STORAGE_KEY, id)
    else window.sessionStorage.removeItem(ACTIVE_CONV_STORAGE_KEY)
  } catch {
    // storage unavailable
  }
}

export function getSavedActiveConvId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage.getItem(ACTIVE_CONV_STORAGE_KEY)
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
interface AIContextType {
  // Chat
  chatMessages: ChatMsg[]
  chatLoading: boolean
  conversations: ConversationSummary[]
  conversationsLoading: boolean
  activeConversationId: string | null
  sendChat: (
    message: string,
    opts?: { patientId?: string; page?: string; skillName?: string }
  ) => Promise<void>
  stopGeneration: () => void
  regenerateLastResponse: (opts?: { patientId?: string; page?: string }) => Promise<void>
  clearChat: () => void
  loadConversations: (restoreActive?: boolean) => Promise<void>
  selectConversation: (id: string) => Promise<void>
  newConversation: () => void
  renameConversation: (id: string, title: string) => Promise<boolean>
  deleteConversation: (id: string) => Promise<boolean>

  // Commands
  commandLoading: boolean
  executeCommand: (
    command: string,
    opts?: { patientId?: string; page?: string }
  ) => Promise<CommandResult | null>

  // Insights
  insights: Insight[]
  insightsLoading: boolean
  loadInsights: () => Promise<void>
  dismissInsight: (id: string) => Promise<void>
  generateInsights: () => Promise<void>

  // Suggestions
  suggestions: Suggestion[]
  loadSuggestions: (page: string, patientId?: string) => Promise<void>
}

const AIContext = createContext<AIContextType | null>(null)

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------
export function AIProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations('ai.provider')
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([])
  const [chatLoading, setChatLoading] = useState(false)
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [conversationsLoading, setConversationsLoading] = useState(false)
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [commandLoading, setCommandLoading] = useState(false)
  const [insights, setInsights] = useState<Insight[]>([])
  const [insightsLoading, setInsightsLoading] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const abortRef = useRef<AbortController | null>(null)

  const streamChatRequest = useCallback(
    async (
      outgoingMessages: ChatMsg[],
      opts?: {
        patientId?: string
        page?: string
        skillName?: string
        conversationId?: string | null
        regenerate?: boolean
      }
    ) => {
      setChatLoading(true)
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      // Optimistic assistant placeholder
      setChatMessages([...outgoingMessages, { role: 'assistant', content: '' }])

      try {
        const body: Record<string, unknown> = {
          messages: outgoingMessages.map((m) => ({ role: m.role, content: m.content })),
          ...(opts?.patientId && { patientId: opts.patientId }),
          ...(opts?.page && { page: opts.page }),
          ...(opts?.skillName && { skillName: opts.skillName }),
          ...(opts?.conversationId && { conversationId: opts.conversationId }),
          ...(opts?.regenerate && { regenerate: true }),
        }

        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        })

        if (!res.ok || !res.body) {
          const rawText = await res.text().catch(() => t('unknownError'))
          let errMsg = rawText
          try {
            const parsed = JSON.parse(rawText)
            if (typeof parsed?.error === 'string') errMsg = parsed.error
          } catch {
            // keep plain text
          }
          setChatMessages((prev) =>
            prev
              .slice(0, -1)
              .concat({ role: 'assistant', content: t('errorPrefix', { message: errMsg }) })
          )
          return
        }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let accumulated = ''
        let buffer = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            try {
              const data = JSON.parse(line.slice(6))
              if (data.error) {
                const errContent = accumulated
                  ? `${accumulated}\n\n${t('errorPrefix', { message: data.error })}`
                  : t('errorPrefix', { message: data.error })
                setChatMessages((prev) => {
                  const next = [...prev]
                  next[next.length - 1] = { role: 'assistant', content: errContent }
                  return next
                })
                break
              }
              if (data.conversationId) {
                setActiveConversationId(data.conversationId)
                saveActiveConvId(data.conversationId)
                setConversations((prev) => {
                  const exists = prev.some((c) => c.id === data.conversationId)
                  const nowIso = new Date().toISOString()
                  if (exists) {
                    return prev
                      .map((c) =>
                        c.id === data.conversationId
                          ? { ...c, title: data.title || c.title, updatedAt: nowIso }
                          : c
                      )
                      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  }
                  return [
                    {
                      id: data.conversationId,
                      title: data.title || 'New Chat',
                      createdAt: nowIso,
                      updatedAt: nowIso,
                    },
                    ...prev,
                  ]
                })
              }
              if (data.done) break
              if (data.text) {
                accumulated += data.text
                setChatMessages((prev) => {
                  const next = [...prev]
                  next[next.length - 1] = { role: 'assistant', content: accumulated }
                  return next
                })
              }
            } catch {
              // ignore malformed SSE fragment
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setChatMessages((prev) => {
            const last = prev[prev.length - 1]
            if (last?.role === 'assistant' && !last.content.trim()) {
              return prev.slice(0, -1)
            }
            return prev
          })
          return
        }
        setChatMessages((prev) =>
          prev.slice(0, -1).concat({ role: 'assistant', content: t('connectionError') })
        )
      } finally {
        setChatLoading(false)
      }
    },
    [t]
  )

  const sendChat = useCallback(
    async (message: string, opts?: { patientId?: string; page?: string; skillName?: string }) => {
      const userMsg: ChatMsg = { role: 'user', content: message }
      const nextMessages = [...chatMessages, userMsg]
      await streamChatRequest(nextMessages, {
        ...opts,
        conversationId: activeConversationId,
      })
    },
    [chatMessages, activeConversationId, streamChatRequest]
  )

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort()
    setChatLoading(false)
  }, [])

  const regenerateLastResponse = useCallback(
    async (opts?: { patientId?: string; page?: string }) => {
      if (chatLoading) return
      const lastUserIndex = [...chatMessages].reverse().findIndex((m) => m.role === 'user')
      if (lastUserIndex === -1) return
      const cutoff = chatMessages.length - lastUserIndex
      const historyUpToLastUser = chatMessages.slice(0, cutoff)
      await streamChatRequest(historyUpToLastUser, {
        ...opts,
        conversationId: activeConversationId,
        regenerate: true,
      })
    },
    [chatLoading, chatMessages, activeConversationId, streamChatRequest]
  )

  const selectConversation = useCallback(async (id: string) => {
    abortRef.current?.abort()
    setChatLoading(true)
    try {
      const res = await fetch(`/api/ai/conversations/${id}`)
      if (!res.ok) return
      const data = await res.json()
      if (data?.conversation) {
        setActiveConversationId(data.conversation.id)
        saveActiveConvId(data.conversation.id)
        setChatMessages(data.conversation.messages || [])
      }
    } catch {
      // silent
    } finally {
      setChatLoading(false)
    }
  }, [])

  const loadConversations = useCallback(
    async (restoreActive = false) => {
      setConversationsLoading(true)
      try {
        const res = await fetch('/api/ai/conversations')
        if (!res.ok) return
        const data = await res.json()
        const list: ConversationSummary[] = data.conversations || []
        setConversations(list)
        if (restoreActive && !activeConversationId) {
          const savedId = getSavedActiveConvId()
          if (savedId && list.some((c) => c.id === savedId)) {
            await selectConversation(savedId)
          }
        }
      } catch {
        // silent
      } finally {
        setConversationsLoading(false)
      }
    },
    [activeConversationId, selectConversation]
  )

  const newConversation = useCallback(() => {
    abortRef.current?.abort()
    setChatLoading(false)
    setActiveConversationId(null)
    saveActiveConvId(null)
    setChatMessages([])
  }, [])

  const clearChat = useCallback(() => {
    newConversation()
  }, [newConversation])

  const renameConversation = useCallback(async (id: string, title: string): Promise<boolean> => {
    const clean = title.trim()
    if (!clean) return false
    try {
      const res = await fetch(`/api/ai/conversations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: clean }),
      })
      if (!res.ok) return false
      const data = await res.json()
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: data.conversation?.title || clean } : c))
      )
      return true
    } catch {
      return false
    }
  }, [])

  const deleteConversation = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/ai/conversations/${id}`, {
          method: 'DELETE',
        })
        if (!res.ok) return false
        setConversations((prev) => prev.filter((c) => c.id !== id))
        if (activeConversationId === id) {
          newConversation()
        }
        return true
      } catch {
        return false
      }
    },
    [activeConversationId, newConversation]
  )

  const executeCommand = useCallback(
    async (
      command: string,
      opts?: { patientId?: string; page?: string }
    ): Promise<CommandResult | null> => {
      setCommandLoading(true)
      try {
        const res = await fetch('/api/ai/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command, ...opts }),
        })
        if (!res.ok) return null
        return await res.json()
      } catch {
        return null
      } finally {
        setCommandLoading(false)
      }
    },
    []
  )

  const loadInsights = useCallback(async () => {
    setInsightsLoading(true)
    try {
      const res = await fetch('/api/ai/insights')
      if (res.ok) {
        const data = await res.json()
        setInsights(data.insights || [])
      }
    } catch {
      // silent
    } finally {
      setInsightsLoading(false)
    }
  }, [])

  const dismissInsight = useCallback(async (id: string) => {
    try {
      await fetch('/api/ai/insights', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, dismissed: true }),
      })
      setInsights((prev) => prev.filter((i) => i.id !== id))
    } catch {
      // silent
    }
  }, [])

  const generateInsights = useCallback(async () => {
    try {
      const res = await fetch('/api/ai/insights', { method: 'POST' })
      if (res.ok) {
        const data = await res.json()
        setInsights((prev) => [...(data.insights || []), ...prev])
      }
    } catch {
      // silent
    }
  }, [])

  const loadSuggestions = useCallback(async (page: string, patientId?: string) => {
    try {
      const params = new URLSearchParams({ page })
      if (patientId) params.set('patientId', patientId)
      const res = await fetch(`/api/ai/suggestions?${params}`)
      if (res.ok) {
        const data = await res.json()
        setSuggestions(data.suggestions || [])
      }
    } catch {
      // silent
    }
  }, [])

  return (
    <AIContext.Provider
      value={{
        chatMessages,
        chatLoading,
        conversations,
        conversationsLoading,
        activeConversationId,
        sendChat,
        stopGeneration,
        regenerateLastResponse,
        clearChat,
        loadConversations,
        selectConversation,
        newConversation,
        renameConversation,
        deleteConversation,
        commandLoading,
        executeCommand,
        insights,
        insightsLoading,
        loadInsights,
        dismissInsight,
        generateInsights,
        suggestions,
        loadSuggestions,
      }}
    >
      {children}
    </AIContext.Provider>
  )
}

export function useAI() {
  const ctx = useContext(AIContext)
  if (!ctx) throw new Error('useAI must be used inside <AIProvider>')
  return ctx
}
