'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import {
  Copy,
  Check,
  RotateCcw,
  Square,
  Trash2,
  Pencil,
  Plus,
  History,
  X,
  MessageSquare,
  Sparkles,
} from 'lucide-react'
import { useAI } from '@/components/ai/ai-provider'
import { useWebVoice } from '@/hooks/use-web-voice'
import { VoiceOrb } from '@/components/ai/voice-orb'
import { AudioWaveform } from '@/components/ai/audio-waveform'
import { MarkdownMessage } from '@/components/ai/markdown-message'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1.5 py-1" aria-label="Thinking">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="block w-1.5 h-1.5 rounded-full bg-primary/60"
          style={{
            animation: 'chat-bounce 1.2s ease-in-out infinite',
            animationDelay: `${i * 0.15}s`,
          }}
        />
      ))}
    </span>
  )
}

function BlinkingCursor() {
  return (
    <span
      className="inline-block w-[2px] h-[1em] bg-current align-text-bottom ml-px"
      style={{ animation: 'chat-blink 0.8s step-end infinite' }}
    />
  )
}

// Icons
function MicIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="2" width="6" height="11" rx="3" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  )
}

function SpeakerIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      {active ? (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </>
      ) : (
        <>
          <line x1="23" y1="9" x2="17" y2="15" />
          <line x1="17" y1="9" x2="23" y2="15" />
        </>
      )}
    </svg>
  )
}

function HandsFreeIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Suggestions — labels and prompts live in the `chat.suggestions` catalogue,
// resolved by key at render. A prompt ending in a space is a fill-in prompt
// (placed in the input for the user to complete); the trailing space is kept
// in the catalogue value and must be preserved by translators.
// ---------------------------------------------------------------------------
const SUGGESTION_KEYS = [
  'dailySummary',
  'registerPatient',
  'bookAppointment',
  'createInvoice',
  'recordPayment',
  'todaysAppointments',
  'overdueInvoices',
  'revenueThisMonth',
  'lowStockItems',
  'patientLookup',
  'createLabOrder',
  'showStaff',
]

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
export default function ChatPage() {
  const t = useTranslations('chat')
  const locale = useLocale()
  const [input, setInput] = useState('')
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [editingConvId, setEditingConvId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const {
    chatMessages = [],
    chatLoading = false,
    conversations = [],
    conversationsLoading = false,
    activeConversationId = null,
    sendChat,
    stopGeneration,
    regenerateLastResponse,
    clearChat,
    loadConversations,
    selectConversation,
    newConversation,
    renameConversation,
    deleteConversation,
  } = useAI()
  const isVoiceRequest = useRef(false)
  const prevMsgCountRef = useRef(0)

  const voice = useWebVoice({
    lang: locale,
    onFinalTranscript: (text) => {
      if (text.trim() && !chatLoading) {
        isVoiceRequest.current = true
        setInput('')
        sendChat(text.trim(), { page: '/chat' })
      }
    },
  })

  // Load saved conversations from Supabase on mount (restores active chat after refresh)
  useEffect(() => {
    loadConversations?.(true)
  }, [loadConversations])

  // Auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // TTS — speak assistant response once streaming finishes
  useEffect(() => {
    if (!voice.ttsEnabled || chatLoading) return
    if (typeof window === 'undefined' || !window.speechSynthesis) return

    const msgs = chatMessages
    if (msgs.length === 0) return
    if (msgs.length <= prevMsgCountRef.current) {
      prevMsgCountRef.current = msgs.length
      return
    }
    prevMsgCountRef.current = msgs.length
    const last = msgs[msgs.length - 1]
    if (last.role !== 'assistant' || !last.content) return

    voice.speakText(last.content)
  }, [chatMessages, chatLoading, voice.ttsEnabled])

  // Show interim transcript in input while listening
  useEffect(() => {
    if (voice.state === 'listening') {
      const display = voice.transcript || voice.interimTranscript
      if (display) setInput(display)
    }
  }, [voice.state, voice.transcript, voice.interimTranscript])

  const handleSend = () => {
    const msg = input.trim()
    if (!msg || chatLoading) return
    isVoiceRequest.current = false
    setInput('')
    if (inputRef.current) {
      inputRef.current.style.height = 'auto'
    }
    sendChat(msg, { page: '/chat' })
  }

  const handleSuggestion = (prompt: string) => {
    if (chatLoading) return
    if (prompt.endsWith(' ')) {
      setInput(prompt)
      inputRef.current?.focus()
    } else {
      isVoiceRequest.current = false
      sendChat(prompt, { page: '/chat' })
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'
  }

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedIndex(idx)
      setTimeout(() => setCopiedIndex((prev) => (prev === idx ? null : prev)), 2000)
    } catch {
      // clipboard unavailable
    }
  }

  const handleCommitRename = async (id: string) => {
    const trimmed = editingTitle.trim()
    if (trimmed) {
      await renameConversation(id, trimmed)
    }
    setEditingConvId(null)
    setEditingTitle('')
  }

  const handleConfirmClear = async () => {
    if (activeConversationId) {
      await deleteConversation(activeConversationId)
    } else {
      clearChat()
    }
    prevMsgCountRef.current = 0
    setConfirmClearOpen(false)
  }

  const handleOrbPress = useCallback(() => {
    if (chatLoading && voice.state !== 'speaking') return
    switch (voice.state) {
      case 'idle':
        voice.startListening()
        break
      case 'listening':
        voice.stopListening()
        break
      case 'speaking':
        voice.interruptSpeaking()
        break
    }
  }, [voice.state, chatLoading])

  const isLastAssistantEmpty =
    chatMessages.length > 0 &&
    chatMessages[chatMessages.length - 1].role === 'assistant' &&
    chatMessages[chatMessages.length - 1].content === ''

  // Effective orb state: show processing when AI is thinking after voice request
  const orbState = chatLoading && isVoiceRequest.current ? 'processing' : voice.state

  const hasMessages = chatMessages.length > 0

  const historyList = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[#E2E8F0] dark:border-[#253449] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold tracking-tight text-[#172B2A] dark:text-[#F1F5F9] truncate">
            Conversations
          </span>
          {conversations.length > 0 && (
            <span className="rounded-full bg-[#F1F5F9] dark:bg-[#1E293B] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {conversations.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            ;(newConversation ?? clearChat)?.()
            prevMsgCountRef.current = 0
            setHistoryOpen(false)
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] dark:bg-[#14B8A6] px-3 py-1.5 text-xs font-medium text-white dark:text-[#042F2E] shadow-2xs hover:opacity-95 transition-opacity shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('newChat')}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto [scrollbar-width:thin] p-3 flex flex-col gap-1.5">
        {conversationsLoading && conversations.length === 0 ? (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] px-2 py-8 text-center">
            Loading...
          </p>
        ) : conversations.length === 0 ? (
          <div className="px-4 py-8 text-center flex flex-col items-center gap-2">
            <div className="w-9 h-9 rounded-xl border border-[#E2E8F0] dark:border-[#253449] bg-[#F8FAFC] dark:bg-[#0B1220] flex items-center justify-center text-[#64748B] dark:text-[#94A3B8]">
              <MessageSquare className="h-4 w-4" />
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">No saved conversations yet</p>
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConversationId
            const isEditing = editingConvId === conv.id
            const isConfirmingDelete = confirmDeleteId === conv.id
            const messageCount = conv._count?.aiMessages
            return (
              <div
                key={conv.id}
                data-active={isActive ? 'true' : 'false'}
                className={cn(
                  'group relative flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors',
                  isActive
                    ? 'bg-[#0F766E]/8 dark:bg-[#14B8A6]/12 border-[#0F766E]/30 dark:border-[#14B8A6]/35 text-[#0F766E] dark:text-[#14B8A6] font-medium shadow-2xs'
                    : 'border-transparent bg-transparent text-[#172B2A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#0B1220]/70 hover:border-[#E2E8F0] dark:hover:border-[#253449]'
                )}
              >
                {isActive && (
                  <span
                    className="w-1 self-stretch rounded-full bg-[#0F766E] dark:bg-[#14B8A6] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <MessageSquare
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    isActive
                      ? 'text-[#0F766E] dark:text-[#14B8A6]'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  )}
                />
                {isEditing ? (
                  <input
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onBlur={() => handleCommitRename(conv.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitRename(conv.id)
                      if (e.key === 'Escape') {
                        setEditingConvId(null)
                        setEditingTitle('')
                      }
                    }}
                    autoFocus
                    aria-label="Rename conversation"
                    className="flex-1 min-w-0 rounded-md border border-[#0F766E]/50 dark:border-[#14B8A6]/50 bg-white dark:bg-[#0B1220] px-2 py-0.5 text-xs text-[#172B2A] dark:text-[#F1F5F9] outline-hidden focus:ring-1 focus:ring-[#0F766E] dark:focus:ring-[#14B8A6]"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      selectConversation?.(conv.id)
                      setHistoryOpen(false)
                    }}
                    className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
                    title={conv.title}
                  >
                    <span className="truncate leading-snug">{conv.title}</span>
                    {typeof messageCount === 'number' && messageCount > 0 && (
                      <span className="text-[11px] font-normal text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {messageCount} {messageCount === 1 ? 'message' : 'messages'}
                      </span>
                    )}
                  </button>
                )}

                {!isEditing && !isConfirmingDelete && (
                  <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setEditingConvId(conv.id)
                        setEditingTitle(conv.title)
                      }}
                      className="p-1 rounded-md hover:bg-white dark:hover:bg-[#111C2E] text-[#64748B] dark:text-[#94A3B8] hover:text-[#172B2A] dark:hover:text-[#F1F5F9] transition-colors"
                      title="Rename conversation"
                      aria-label="Rename conversation"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setConfirmDeleteId(conv.id)
                      }}
                      className="p-1 rounded-md hover:bg-white dark:hover:bg-[#111C2E] text-[#64748B] dark:text-[#94A3B8] hover:text-destructive transition-colors"
                      title="Delete conversation"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {isConfirmingDelete && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteConversation?.(conv.id)
                        setConfirmDeleteId(null)
                      }}
                      className="px-2 py-0.5 rounded-md bg-destructive text-destructive-foreground text-[10px] font-medium"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-0.5 rounded-md border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#0B1220] text-[#172B2A] dark:text-[#F1F5F9] text-[10px]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )

  return (
    <div
      data-chat-layout="right-sidebar"
      className="flex h-[calc(100dvh-8.25rem)] md:h-[calc(100dvh-9.25rem)] lg:h-[calc(100dvh-9.75rem)] min-h-[480px] w-full gap-3 lg:gap-4 overflow-hidden"
    >
      <style jsx global>{`
        @keyframes chat-bounce {
          0%,
          60%,
          100% {
            transform: translateY(0);
            opacity: 0.4;
          }
          30% {
            transform: translateY(-4px);
            opacity: 1;
          }
        }
        @keyframes chat-blink {
          0%,
          100% {
            opacity: 1;
          }
          50% {
            opacity: 0;
          }
        }
      `}</style>

      {/* Main chat area — LEFT and CENTER */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden rounded-2xl border border-[#E2E8F0] dark:border-[#253449] bg-[#F8FAFC] dark:bg-[#0B1220] shadow-2xs">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#111C2E] px-4 md:px-6 py-3.5 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 border border-[#0F766E]/20 dark:border-[#14B8A6]/25 flex items-center justify-center shrink-0 text-[#0F766E] dark:text-[#14B8A6]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-semibold tracking-tight text-[#172B2A] dark:text-[#F1F5F9] truncate">
                {t('title')}
              </h1>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
                {voice.handsFreeMode ? t('subtitleHandsFree') : t('subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
            {/* Hands-free toggle */}
            {voice.voiceSupported && (
              <button
                onClick={voice.toggleHandsFree}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 sm:px-3 text-xs font-medium transition-colors border',
                  voice.handsFreeMode
                    ? 'bg-[#0F766E] dark:bg-[#14B8A6] text-white dark:text-[#042F2E] border-[#0F766E] dark:border-[#14B8A6] shadow-2xs'
                    : 'bg-white dark:bg-[#0B1220] text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 hover:text-[#172B2A] dark:hover:text-[#F1F5F9] border-[#E2E8F0] dark:border-[#253449]'
                )}
                title={t('handsFreeTitle')}
              >
                <HandsFreeIcon />
                <span className="hidden sm:inline">{t('handsFree')}</span>
              </button>
            )}
            {/* TTS toggle */}
            <button
              onClick={voice.toggleTts}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 sm:px-3 text-xs font-medium transition-colors border',
                voice.ttsEnabled
                  ? 'bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#14B8A6] border-[#0F766E]/25 dark:border-[#14B8A6]/30'
                  : 'bg-white dark:bg-[#0B1220] text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 hover:text-[#172B2A] dark:hover:text-[#F1F5F9] border-[#E2E8F0] dark:border-[#253449]'
              )}
              title={voice.ttsEnabled ? t('voiceOnTitle') : t('voiceOffTitle')}
            >
              <SpeakerIcon active={voice.ttsEnabled} />
              <span className="hidden sm:inline">
                {voice.ttsEnabled ? t('voiceOn') : t('voiceOff')}
              </span>
            </button>
            {/* New chat & Clear conversation */}
            {hasMessages && (
              <>
                <button
                  onClick={() => {
                    ;(newConversation ?? clearChat)?.()
                    prevMsgCountRef.current = 0
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#0B1220] px-2.5 sm:px-3 text-xs font-medium text-[#172B2A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5 sm:hidden" />
                  <span>{t('newChat')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#0B1220] px-2.5 sm:px-3 text-xs font-medium text-danger hover:bg-pastel-coral/50 hover:border-danger/30 transition-colors"
                  title="Clear conversation"
                  aria-label="Clear conversation"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              </>
            )}
            {/* Mobile right drawer toggle */}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#0B1220] text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 hover:text-[#172B2A] dark:hover:text-[#F1F5F9] transition-colors"
              aria-label="Open conversation history"
              title="Conversations"
            >
              <History className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Clear confirmation banner */}
        {confirmClearOpen && (
          <div className="border-b border-danger/20 bg-pastel-coral/40 dark:bg-pastel-coral/25 px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 text-xs shrink-0">
            <span className="font-medium text-[#172B2A] dark:text-[#F1F5F9]">
              Clear this conversation permanently?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmClear}
                className="rounded-lg bg-destructive px-2.5 py-1 text-destructive-foreground font-medium hover:opacity-95"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-lg border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#111C2E] px-2.5 py-1 font-medium text-[#172B2A] dark:text-[#F1F5F9] hover:bg-muted"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto [scrollbar-width:thin] scroll-smooth">
          {!hasMessages ? (
            /* Empty state */
            <div className="flex flex-col items-center justify-center min-h-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
              {/* Voice orb */}
              {voice.voiceSupported && (
                <div className="mb-3">
                  <VoiceOrb
                    state={orbState}
                    audioLevel={voice.audioLevel}
                    size={112}
                    onPress={handleOrbPress}
                    disabled={chatLoading && !isVoiceRequest.current}
                  />
                </div>
              )}

              {/* Waveform */}
              {(orbState === 'listening' || orbState === 'speaking') && (
                <div className="mb-3 h-9">
                  <AudioWaveform
                    audioLevel={voice.audioLevel}
                    state={orbState}
                    barCount={28}
                    width={240}
                    height={34}
                  />
                </div>
              )}

              {/* Status text */}
              {orbState === 'listening' && (
                <div className="flex items-center gap-2 text-sm text-red-500 font-medium mb-3">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                  </span>
                  {voice.interimTranscript || voice.transcript || t('status.listening')}
                </div>
              )}
              {orbState === 'processing' && (
                <p className="text-sm text-[#0F766E] dark:text-[#14B8A6] font-medium mb-3">
                  {t('status.thinking')}
                </p>
              )}
              {orbState === 'speaking' && (
                <p className="text-sm text-info font-medium mb-3">{t('status.speakingLong')}</p>
              )}

              {/* Welcome text */}
              {orbState === 'idle' && (
                <>
                  {!voice.voiceSupported && (
                    <div className="w-14 h-14 rounded-2xl bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 border border-[#0F766E]/20 dark:border-[#14B8A6]/25 flex items-center justify-center mb-4 text-[#0F766E] dark:text-[#14B8A6]">
                      <Sparkles className="h-6 w-6" />
                    </div>
                  )}
                  <h2 className="text-xl font-semibold tracking-tight text-center text-[#172B2A] dark:text-[#F1F5F9] mb-1.5">
                    {t('welcomeTitle')}
                  </h2>
                  <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mb-1.5 text-center max-w-md">
                    {t('welcomeDescription')}
                  </p>
                  {voice.voiceSupported ? (
                    <p className="text-xs text-[#0F766E] dark:text-[#14B8A6] mb-5 text-center">
                      {t('voiceHint')}
                    </p>
                  ) : (
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-5 text-center">
                      {t('plainEnglish')}
                    </p>
                  )}
                </>
              )}

              {/* Suggestion chips */}
              {orbState === 'idle' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-w-3xl w-full">
                  {SUGGESTION_KEYS.map((key) => {
                    const label = t(`suggestions.${key}.label`)
                    const prompt = t(`suggestions.${key}.prompt`)
                    return (
                      <button
                        key={key}
                        onClick={() => handleSuggestion(prompt)}
                        className="rounded-xl border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#111C2E] px-3.5 py-3 text-left shadow-2xs hover:border-[#0F766E]/40 dark:hover:border-[#14B8A6]/45 hover:bg-[#0F766E]/5 dark:hover:bg-[#14B8A6]/8 transition-colors group"
                      >
                        <p className="text-[13px] font-medium text-[#172B2A] dark:text-[#F1F5F9] group-hover:text-[#0F766E] dark:group-hover:text-[#14B8A6] transition-colors">
                          {label}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                          {prompt.endsWith(' ') ? `"${prompt.trim()}..."` : `"${prompt}"`}
                        </p>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Message list */
            <div className="max-w-3xl lg:max-w-[840px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5">
              {chatMessages.map((msg, i) => {
                const isLast = i === chatMessages.length - 1
                const isStreaming = chatLoading && msg.role === 'assistant' && isLast
                const isEmpty = msg.content === ''
                if (isStreaming && isEmpty) return null

                const msgTime =
                  'createdAt' in msg &&
                  typeof (msg as { createdAt?: string }).createdAt === 'string'
                    ? new Date((msg as { createdAt?: string }).createdAt!).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : null

                return (
                  <div
                    key={msg.id || i}
                    className={cn(
                      'flex items-start gap-3',
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    )}
                  >
                    {msg.role === 'assistant' && (
                      <div
                        className="w-8 h-8 rounded-xl bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 border border-[#0F766E]/20 dark:border-[#14B8A6]/25 flex items-center justify-center shrink-0 mt-0.5 text-[#0F766E] dark:text-[#14B8A6]"
                        aria-hidden="true"
                      >
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={cn(
                        'flex flex-col gap-1.5 min-w-0',
                        msg.role === 'user'
                          ? 'items-end max-w-[82%] sm:max-w-[70%]'
                          : 'items-start max-w-[90%] sm:max-w-[82%]'
                      )}
                    >
                      <div
                        className={cn(
                          'flex items-center gap-2 px-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]',
                          msg.role === 'user' && 'flex-row-reverse'
                        )}
                      >
                        <span className="font-medium text-[#172B2A]/85 dark:text-[#F1F5F9]/85">
                          {msg.role === 'assistant' ? 'Dental AI' : 'You'}
                        </span>
                        {msgTime && <span className="tabular-nums">{msgTime}</span>}
                      </div>

                      <div
                        className={cn(
                          'text-sm leading-relaxed overflow-hidden',
                          msg.role === 'user'
                            ? 'rounded-2xl rounded-tr-xs bg-[#0F766E] dark:bg-[#14B8A6] px-4 py-3 text-white dark:text-[#042F2E] shadow-xs'
                            : 'w-full rounded-2xl rounded-tl-xs border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#111C2E] px-4 py-3.5 text-[#172B2A] dark:text-[#F1F5F9] shadow-2xs dark:shadow-none'
                        )}
                      >
                        {msg.role === 'assistant' ? (
                          <div className="min-w-0">
                            <MarkdownMessage content={msg.content} />
                            {isStreaming && !isEmpty && <BlinkingCursor />}
                          </div>
                        ) : (
                          <div className="whitespace-pre-wrap wrap-break-word text-[13.5px] leading-[1.55]">
                            {msg.content}
                          </div>
                        )}
                      </div>

                      {msg.role === 'assistant' && !isStreaming && msg.content && (
                        <div className="flex items-center gap-2 px-0.5">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.content, i)}
                            className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-0.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] hover:border-[#E2E8F0] dark:hover:border-[#253449] hover:bg-white dark:hover:bg-[#111C2E] hover:text-[#172B2A] dark:hover:text-[#F1F5F9] transition-colors"
                            aria-label="Copy response"
                          >
                            {copiedIndex === i ? (
                              <>
                                <Check className="h-3 w-3 text-success" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          {isLast && !chatLoading && (
                            <button
                              type="button"
                              onClick={() => regenerateLastResponse?.({ page: '/chat' })}
                              className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-0.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] hover:border-[#E2E8F0] dark:hover:border-[#253449] hover:bg-white dark:hover:bg-[#111C2E] hover:text-[#172B2A] dark:hover:text-[#F1F5F9] transition-colors"
                              aria-label="Regenerate response"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Regenerate</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {msg.role === 'user' && (
                      <div
                        className="w-8 h-8 rounded-xl bg-[#0F766E]/12 dark:bg-[#14B8A6]/15 border border-[#0F766E]/20 dark:border-[#14B8A6]/25 flex items-center justify-center shrink-0 mt-0.5 text-[#0F766E] dark:text-[#14B8A6]"
                        aria-hidden="true"
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Typing indicator */}
              {chatLoading && isLastAssistantEmpty && (
                <div className="flex items-start gap-3">
                  <div
                    className="w-8 h-8 rounded-xl bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 border border-[#0F766E]/20 dark:border-[#14B8A6]/25 flex items-center justify-center shrink-0 text-[#0F766E] dark:text-[#14B8A6]"
                    aria-hidden="true"
                  >
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="rounded-2xl rounded-tl-xs border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#111C2E] px-4 py-3 shadow-2xs dark:shadow-none">
                    <TypingDots />
                  </div>
                </div>
              )}

              {/* In-conversation voice section */}
              {voice.voiceSupported && (
                <div className="flex flex-col items-center py-2">
                  <VoiceOrb
                    state={orbState}
                    audioLevel={voice.audioLevel}
                    size={64}
                    onPress={handleOrbPress}
                    disabled={chatLoading && !isVoiceRequest.current}
                  />
                  {(orbState === 'listening' || orbState === 'speaking') && (
                    <div className="mt-2">
                      <AudioWaveform
                        audioLevel={voice.audioLevel}
                        state={orbState}
                        barCount={20}
                        width={160}
                        height={24}
                      />
                    </div>
                  )}
                  {orbState === 'listening' && (
                    <p className="text-xs text-red-500 font-medium mt-1.5">
                      {voice.interimTranscript || voice.transcript || t('status.listening')}
                    </p>
                  )}
                  {orbState === 'processing' && (
                    <p className="text-xs text-[#0F766E] dark:text-[#14B8A6] font-medium mt-1.5">
                      {t('status.thinking')}
                    </p>
                  )}
                  {orbState === 'speaking' && (
                    <p className="text-xs text-info font-medium mt-1.5">{t('status.speaking')}</p>
                  )}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input area */}
        <div className="border-t border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#111C2E] px-4 sm:px-6 py-3.5 shrink-0">
          <div className="max-w-3xl lg:max-w-[840px] mx-auto rounded-2xl border border-[#E2E8F0] dark:border-[#253449] bg-[#F8FAFC] dark:bg-[#0B1220] px-3 py-2 flex gap-2 items-end shadow-2xs focus-within:border-[#0F766E] dark:focus-within:border-[#14B8A6] focus-within:ring-2 focus-within:ring-[#0F766E]/15 dark:focus-within:ring-[#14B8A6]/20 transition-[border-color,box-shadow]">
            <textarea
              ref={inputRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                }
              }}
              placeholder={
                voice.state === 'listening' ? t('status.listening') : t('inputPlaceholder')
              }
              rows={1}
              className="flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm text-[#172B2A] dark:text-[#F1F5F9] outline-hidden placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] max-h-36"
            />
            {/* Mic button */}
            {voice.voiceSupported && (
              <button
                onClick={() => {
                  if (voice.state === 'listening') {
                    voice.stopListening()
                  } else if (voice.state === 'speaking') {
                    voice.interruptSpeaking()
                  } else {
                    voice.startListening()
                  }
                }}
                disabled={chatLoading && voice.state === 'idle'}
                className={cn(
                  'rounded-xl p-2.5 transition-all shrink-0',
                  voice.state === 'listening'
                    ? 'bg-red-500 text-white hover:bg-red-600 shadow-xs shadow-red-200 dark:shadow-red-900/30'
                    : voice.state === 'speaking'
                      ? 'bg-[#0F766E] dark:bg-[#14B8A6] text-white dark:text-[#042F2E]'
                      : 'bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#253449] hover:bg-muted text-[#64748B] dark:text-[#94A3B8] hover:text-[#172B2A] dark:hover:text-[#F1F5F9] disabled:opacity-40'
                )}
                aria-label={
                  voice.state === 'listening'
                    ? t('mic.stopListening')
                    : voice.state === 'speaking'
                      ? t('mic.stopSpeaking')
                      : t('mic.start')
                }
                title={
                  voice.state === 'listening'
                    ? t('mic.stopListening')
                    : voice.state === 'speaking'
                      ? t('mic.stopSpeaking')
                      : t('mic.speak')
                }
              >
                <span className="relative flex items-center justify-center">
                  {voice.state === 'listening' && (
                    <span className="absolute inset-0 rounded-full bg-red-400/30 animate-ping" />
                  )}
                  <MicIcon size={18} />
                </span>
              </button>
            )}
            {/* Stop generating or Send button */}
            {chatLoading ? (
              <button
                type="button"
                onClick={stopGeneration}
                className="rounded-xl bg-destructive px-3.5 py-2.5 text-destructive-foreground hover:opacity-90 transition-opacity shrink-0 inline-flex items-center gap-1.5 text-xs font-medium"
                aria-label="Stop generating"
                title="Stop generating"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={!input.trim()}
                className="rounded-xl bg-[#0F766E] dark:bg-[#14B8A6] px-3.5 py-2.5 text-white dark:text-[#042F2E] disabled:opacity-40 hover:opacity-90 transition-opacity shrink-0"
                aria-label={t('send')}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="m22 2-7 20-4-9-9-4z" />
                  <path d="M22 2 11 13" />
                </svg>
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] text-center mt-2">
            {t('disclaimer')}
          </p>
        </div>
      </div>

      {/* Tablet & Desktop right conversation history sidebar */}
      <aside
        aria-label="Conversation history"
        className="hidden md:flex md:w-[248px] lg:w-[320px] xl:w-[344px] shrink-0 h-full flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] dark:border-[#253449] bg-white dark:bg-[#111C2E] shadow-2xs"
      >
        {historyList}
      </aside>

      {/* Mobile slide-in drawer from RIGHT */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex justify-end md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setHistoryOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Conversation history drawer"
            className="relative z-10 w-[300px] max-w-[85vw] bg-white dark:bg-[#111C2E] border-l border-[#E2E8F0] dark:border-[#253449] flex flex-col h-full shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E8F0] dark:border-[#253449]">
              <span className="text-sm font-semibold text-[#172B2A] dark:text-[#F1F5F9]">
                History
              </span>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#0B1220] transition-colors"
                aria-label="Close history"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">{historyList}</div>
          </aside>
        </div>
      )}
    </div>
  )
}
