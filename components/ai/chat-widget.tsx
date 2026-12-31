'use client'

import { useState, useRef, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslations, useLocale } from 'next-intl'
import { useAI } from './ai-provider'
import { MarkdownMessage } from './markdown-message'
import { useWebVoice } from '@/hooks/use-web-voice'
import { cn } from '@/lib/utils'
import { useAnimatedPresence } from '@/components/ui/motion'
import { gsap, useGSAP, prefersReducedMotion } from '@/lib/gsap'

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------
function MicIcon({ listening }: { listening: boolean }) {
  return (
    <span className="relative flex items-center justify-center">
      {listening && <span className="absolute inset-0 rounded-full bg-red-500/30 animate-ping" />}
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={listening ? 'text-red-500' : ''}
      >
        <rect x="9" y="2" width="6" height="11" rx="3" />
        <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
        <line x1="12" y1="19" x2="12" y2="22" />
      </svg>
    </span>
  )
}

function SpeakerIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={active ? 'text-primary' : 'opacity-50'}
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

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-[3px] py-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="block w-[6px] h-[6px] rounded-full bg-current opacity-40"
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

// ---------------------------------------------------------------------------
// ChatWidget
// ---------------------------------------------------------------------------
export function ChatWidget() {
  const t = useTranslations('ai.widget')
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const prevMsgCountRef = useRef(0)
  const pathname = usePathname()
  const { chatMessages, chatLoading, sendChat, stopGeneration, clearChat } = useAI()
  const { mounted: panelMounted, state: panelState } = useAnimatedPresence(open, 200)
  const { contextSafe } = useGSAP()

  const handleChatEnter = contextSafe((e: React.MouseEvent<HTMLButtonElement>) => {
    if (prefersReducedMotion()) return
    gsap.to(e.currentTarget, {
      scale: 1.04,
      duration: 0.2,
      ease: 'power2.out',
      overwrite: 'auto',
    })
  })

  const handleChatLeave = contextSafe((e: React.MouseEvent<HTMLButtonElement>) => {
    if (prefersReducedMotion()) return
    gsap.to(e.currentTarget, {
      scale: 1,
      duration: 0.2,
      ease: 'power2.out',
      overwrite: 'auto',
    })
  })

  const handleChatDown = contextSafe((e: React.MouseEvent<HTMLButtonElement>) => {
    if (prefersReducedMotion()) return
    gsap.to(e.currentTarget, {
      scale: 0.97,
      duration: 0.12,
      ease: 'power2.out',
      overwrite: 'auto',
    })
  })

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open])

  const voice = useWebVoice({
    lang: locale,
    onFinalTranscript: (text) => {
      if (text.trim() && !chatLoading) {
        setInput('')
        sendChat(text.trim(), { page: pathname })
      }
    },
  })

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  // Focus input when opened
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 100)
  }, [open])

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
    setInput('')
    sendChat(msg, { page: pathname })
  }

  const isLastAssistantEmpty =
    chatMessages.length > 0 &&
    chatMessages[chatMessages.length - 1].role === 'assistant' &&
    chatMessages[chatMessages.length - 1].content === ''

  const listening = voice.state === 'listening'

  // Hide widget on the dedicated /chat page to avoid overlapping the full chat UI
  if (pathname === '/chat') return null

  return (
    <>
      {/* Floating bubble */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          onMouseEnter={handleChatEnter}
          onMouseLeave={handleChatLeave}
          onMouseDown={handleChatDown}
          onMouseUp={handleChatEnter}
          className="fixed bottom-6 right-6 z-40 flex items-center justify-center w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg hover:shadow-xl transition-shadow duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          aria-label={t('openChat')}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </button>
      )}

      {/* Chat panel */}
      {panelMounted && (
        <div
          data-state={panelState}
          className={cn(
            'fixed bottom-0 right-0 z-40 w-full max-w-sm h-[min(520px,85dvh)] flex flex-col border border-t-0 rounded-tl-lg bg-background shadow-xl duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 data-[state=open]:slide-in-from-bottom-4 data-[state=closed]:slide-out-to-bottom-4',
            panelState === 'closed' && 'pointer-events-none'
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b px-4 py-3 bg-primary text-primary-foreground rounded-tl-lg">
            <div>
              <p className="font-semibold text-sm">{t('title')}</p>
              <p className="text-xs opacity-70">
                {voice.handsFreeMode ? t('subtitleHandsFree') : t('subtitle')}
              </p>
            </div>
            <div className="flex gap-2 items-center">
              {/* Hands-free toggle */}
              {voice.voiceSupported && (
                <button
                  onClick={voice.toggleHandsFree}
                  className={cn(
                    'rounded-md px-1.5 py-1 text-[10px] font-medium transition-all',
                    voice.handsFreeMode
                      ? 'bg-primary-foreground text-primary'
                      : 'opacity-60 hover:opacity-100 border border-primary-foreground/30'
                  )}
                  aria-label={t('toggleHandsFree')}
                  title={t('handsFreeTitle')}
                >
                  {t('hf')}
                </button>
              )}
              {/* TTS toggle */}
              <button
                onClick={voice.toggleTts}
                className="p-2 -m-1 opacity-60 hover:opacity-100 transition-opacity"
                aria-label={voice.ttsEnabled ? t('muteResponses') : t('readResponses')}
                title={voice.ttsEnabled ? t('voiceOnTitle') : t('voiceOffTitle')}
              >
                <SpeakerIcon active={voice.ttsEnabled} />
              </button>
              <button
                onClick={clearChat}
                className="p-2 -m-1 opacity-60 hover:opacity-100 transition-opacity"
                aria-label={t('clearChat')}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </button>
              <button
                onClick={() => setOpen(false)}
                className="p-2 -m-1 opacity-60 hover:opacity-100 transition-opacity"
                aria-label={t('close')}
              >
                <svg
                  width="16"
                  height="16"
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

          {/* Messages */}
          <div className="flex-1 overflow-auto p-3 space-y-3">
            {chatMessages.length === 0 && (
              <div className="text-center text-sm text-muted-foreground mt-8 px-4">
                <p className="font-medium mb-1">{t('emptyTitle')}</p>
                <p className="text-xs">{t('emptyDescription')}</p>
                {voice.voiceSupported && (
                  <p className="text-xs text-primary mt-1">{t('voiceHint')}</p>
                )}
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {['dailySummary', 'registerPatient', 'bookAppointment', 'todaysSchedule'].map(
                    (key) => {
                      const hint = t(`hints.${key}`)
                      return (
                        <button
                          key={key}
                          onClick={() => {
                            setInput(hint)
                            inputRef.current?.focus()
                          }}
                          className="rounded-full border px-3 py-1 text-xs transition-[color,background-color,border-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-muted hover:border-primary/40 active:scale-[0.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {hint}
                        </button>
                      )
                    }
                  )}
                </div>
              </div>
            )}

            {chatMessages.map((msg, i) => {
              const isStreaming =
                chatLoading && msg.role === 'assistant' && i === chatMessages.length - 1
              const isEmpty = msg.content === ''
              if (isStreaming && isEmpty) return null

              return (
                <div
                  key={i}
                  className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}
                >
                  <div
                    className={cn(
                      'max-w-[88%] px-3.5 py-2.5 text-sm leading-relaxed',
                      msg.role === 'user'
                        ? 'rounded-2xl rounded-tr-xs bg-primary text-primary-foreground shadow-xs'
                        : 'rounded-2xl rounded-tl-xs border border-border/90 bg-card text-foreground shadow-2xs'
                    )}
                  >
                    {msg.role === 'assistant' ? (
                      <MarkdownMessage content={msg.content} />
                    ) : (
                      <span className="whitespace-pre-wrap wrap-break-word">{msg.content}</span>
                    )}
                    {isStreaming && !isEmpty && <BlinkingCursor />}
                  </div>
                </div>
              )
            })}

            {/* Typing indicator */}
            {chatLoading && isLastAssistantEmpty && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-tl-xs border border-border/90 bg-card text-muted-foreground px-4 py-2.5 shadow-2xs">
                  <TypingDots />
                </div>
              </div>
            )}

            {/* Listening indicator */}
            {listening && (
              <div className="flex justify-center">
                <div className="flex items-center gap-2 text-xs text-red-500 font-medium bg-red-50 dark:bg-red-950/30 rounded-full px-3 py-1.5">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                  </span>
                  {voice.interimTranscript || voice.transcript || t('listening')}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="border-t p-3 flex gap-2 items-end">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                }
              }}
              placeholder={listening ? t('listening') : t('inputPlaceholder')}
              rows={1}
              className="flex-1 resize-none rounded-md border bg-muted px-3 py-2 text-sm outline-hidden placeholder:text-muted-foreground focus:ring-2 focus:ring-primary"
            />
            {/* Mic button */}
            {voice.voiceSupported && (
              <button
                onClick={() => {
                  if (voice.state === 'listening') voice.stopListening()
                  else if (voice.state === 'speaking') voice.interruptSpeaking()
                  else voice.startListening()
                }}
                disabled={chatLoading && voice.state === 'idle'}
                className={cn(
                  'rounded-md px-2.5 py-2 text-sm transition-all disabled:opacity-40',
                  listening
                    ? 'bg-red-500 text-white hover:bg-red-600'
                    : 'bg-muted border hover:bg-accent'
                )}
                aria-label={listening ? t('micStop') : t('micStart')}
                title={listening ? t('micStop') : t('micSpeak')}
              >
                <MicIcon listening={listening} />
              </button>
            )}
            {chatLoading ? (
              <button
                type="button"
                onClick={stopGeneration}
                className="rounded-md bg-destructive px-3 py-2 text-destructive-foreground text-sm hover:opacity-90 transition-opacity"
                aria-label="Stop generating"
              >
                Stop
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={!input.trim()}
                className="rounded-md bg-primary px-3 py-2 text-primary-foreground text-sm transition-[color,background-color,opacity,box-shadow,transform] duration-200 disabled:opacity-40 hover:-translate-y-0.5 hover:opacity-90 hover:shadow-sm active:scale-[0.98] disabled:hover:translate-y-0 disabled:active:scale-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('send')}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
