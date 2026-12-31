// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'

vi.mock('@/lib/utils', () => ({
  cn: (...args: unknown[]) => args.filter(Boolean).join(' '),
}))

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en-IN',
}))

const mockUseAI = vi.fn()
vi.mock('@/components/ai/ai-provider', () => ({
  useAI: () => mockUseAI(),
}))

vi.mock('@/hooks/use-web-voice', () => ({
  useWebVoice: () => ({
    state: 'idle',
    audioLevel: 0,
    transcript: '',
    interimTranscript: '',
    ttsEnabled: false,
    handsFreeMode: false,
    voiceSupported: false,
    toggleTts: vi.fn(),
    toggleHandsFree: vi.fn(),
    startListening: vi.fn(),
    stopListening: vi.fn(),
    interruptSpeaking: vi.fn(),
    speakText: vi.fn(),
  }),
}))

import { MarkdownMessage } from '@/components/ai/markdown-message'
import ChatPage from '@/app/(dashboard)/chat/page'

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})

describe('MarkdownMessage', () => {
  it('renders structured daily clinic summary sections without duplicate bullets', () => {
    const summary = `DAILY CLINIC SUMMARY

- Total Patients: 1
- New Patients: 0

APPOINTMENTS
- Total: 0
- Completed: 0
- Cancelled: 0
- No-Shows: 0

BILLING
- Collected Today: ₹0
- Pending Invoices: 0
- Overdue Invoices: 0

INVENTORY
- Low Stock Items: 0

LABORATORY
- Active Lab Orders: 0`

    const { container } = render(<MarkdownMessage content={summary} />)

    expect(screen.getByText('DAILY CLINIC SUMMARY')).toBeInTheDocument()
    expect(screen.getByText('APPOINTMENTS')).toBeInTheDocument()
    expect(screen.getByText('BILLING')).toBeInTheDocument()
    expect(screen.getByText('INVENTORY')).toBeInTheDocument()
    expect(screen.getByText('LABORATORY')).toBeInTheDocument()
    expect(screen.getByText('Total Patients')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText('Collected Today')).toBeInTheDocument()
    expect(screen.getByText('₹0')).toBeInTheDocument()
    expect(screen.getByText('Active Lab Orders')).toBeInTheDocument()

    // Ensure no raw bullet characters leak inside rendered labels or values
    expect(container.textContent).not.toContain('• -')
    expect(container.textContent).not.toContain('- •')
    expect(container.querySelectorAll('dl').length).toBe(5)
  })

  it('normalizes duplicate bullet prefixes and renders markdown tables cleanly', () => {
    const content = `### Follow-up Plan

- • Confirm root canal slot
* - Collect pending balance: **₹2,500**

| Patient | Status | Balance |
| --- | --- | --- |
| Ankur Patel | Confirmed | ₹2,500 |`

    const { container } = render(<MarkdownMessage content={content} />)

    expect(screen.getByText('Follow-up Plan')).toBeInTheDocument()
    expect(screen.getByText('Confirm root canal slot')).toBeInTheDocument()
    expect(screen.getByText('Ankur Patel')).toBeInTheDocument()
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
    expect(screen.getAllByText('₹2,500').length).toBe(2)
    expect(container.textContent).not.toContain('• Confirm')
    expect(container.textContent).not.toContain('- Collect')
  })
})

describe('ChatPage redesigned UI', () => {
  it('renders sidebar conversations, header controls, right-aligned user bubble, and left-aligned assistant card', () => {
    const sendChat = vi.fn()
    const newConversation = vi.fn()
    const selectConversation = vi.fn()

    mockUseAI.mockReturnValue({
      chatMessages: [
        { id: 'm1', role: 'user', content: 'Show daily clinic summary' },
        {
          id: 'm2',
          role: 'assistant',
          content: 'DAILY CLINIC SUMMARY\n\n- Total Patients: 12\n- Collected Today: ₹4,500',
        },
      ],
      chatLoading: false,
      conversations: [
        {
          id: 'c1',
          title: 'Daily clinic overview',
          createdAt: '2026-12-30T09:00:00Z',
          updatedAt: '2026-12-30T09:05:00Z',
          _count: { aiMessages: 4 },
        },
      ],
      conversationsLoading: false,
      activeConversationId: 'c1',
      sendChat,
      stopGeneration: vi.fn(),
      regenerateLastResponse: vi.fn(),
      clearChat: vi.fn(),
      loadConversations: vi.fn(),
      selectConversation,
      newConversation,
      renameConversation: vi.fn(),
      deleteConversation: vi.fn(),
    })

    const { container } = render(<ChatPage />)

    // Layout structure: main chat area first (LEFT/CENTER), Conversations sidebar second (RIGHT)
    const root = container.querySelector('[data-chat-layout="right-sidebar"]')
    expect(root).toBeTruthy()
    const mainAndAside = Array.from(root!.children).filter(
      (el) => el.tagName === 'DIV' || el.tagName === 'ASIDE'
    )
    expect(mainAndAside[0].tagName).toBe('DIV')
    expect(mainAndAside[1].tagName).toBe('ASIDE')
    expect(mainAndAside[1].getAttribute('aria-label')).toBe('Conversation history')

    // Sidebar conversation item, count & active indicator
    expect(screen.getByText('Daily clinic overview')).toBeInTheDocument()
    expect(screen.getByText('4 messages')).toBeInTheDocument()
    expect(container.querySelector('[data-active="true"]')).toBeTruthy()

    // Header actions
    expect(screen.getByText('title')).toBeInTheDocument()
    expect(screen.getAllByText('newChat').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByLabelText('Clear conversation')).toBeInTheDocument()

    // User & assistant message alignment and labels
    expect(screen.getByText('You')).toBeInTheDocument()
    expect(screen.getByText('Dental AI')).toBeInTheDocument()
    expect(screen.getByText('Show daily clinic summary')).toBeInTheDocument()
    expect(screen.getByText('Total Patients')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('₹4,500')).toBeInTheDocument()

    // Assistant action buttons
    expect(screen.getByLabelText('Copy response')).toBeInTheDocument()
    expect(screen.getByLabelText('Regenerate response')).toBeInTheDocument()

    // Selecting conversation triggers callback
    fireEvent.click(screen.getByText('Daily clinic overview'))
    expect(selectConversation).toHaveBeenCalledWith('c1')

    // Mobile right drawer opens & closes cleanly
    fireEvent.click(screen.getByLabelText('Open conversation history'))
    expect(screen.getByLabelText('Conversation history drawer')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Close history'))
    expect(screen.queryByLabelText('Conversation history drawer')).not.toBeInTheDocument()
  })
})
