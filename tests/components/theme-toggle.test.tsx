// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'

const mockSetTheme = vi.fn()
let mockTheme = 'light'

vi.mock('next-themes', () => ({
  useTheme: () => ({
    theme: mockTheme,
    setTheme: mockSetTheme,
  }),
}))

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}))

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onClick,
    className,
  }: {
    children: React.ReactNode
    onClick?: () => void
    className?: string
  }) => (
    <button type="button" role="menuitem" onClick={onClick} className={className}>
      {children}
    </button>
  ),
}))

import { ThemeToggle } from '@/components/layout/theme-toggle'

beforeEach(() => {
  vi.clearAllMocks()
  mockTheme = 'light'
})

describe('ThemeToggle', () => {
  it('renders both Sun and Moon icons guarded by data-theme-icon inside a centered stage', () => {
    const { container } = render(<ThemeToggle />)

    const toggleButton = screen.getByRole('button', { name: 'toggle' })
    expect(toggleButton).toBeInTheDocument()
    expect(toggleButton.className).toContain('group/theme')
    expect(toggleButton.className).toContain('motion-reduce:transition-none')

    const themeIcons = container.querySelectorAll('[data-theme-icon]')
    expect(themeIcons.length).toBe(2)

    const sunClass = themeIcons[0].getAttribute('class') || ''
    const moonClass = themeIcons[1].getAttribute('class') || ''

    expect(sunClass).toContain('scale-100')
    expect(sunClass).toContain('dark:scale-0')
    expect(sunClass).toContain('dark:-rotate-90')
    expect(sunClass).toContain('motion-reduce:transition-none')

    expect(moonClass).toContain('scale-0')
    expect(moonClass).toContain('dark:scale-100')
    expect(moonClass).toContain('dark:rotate-0')
    expect(moonClass).toContain('motion-reduce:transition-none')
  })

  it('switches themes via dropdown items without changing theme functionality', () => {
    render(<ThemeToggle />)

    fireEvent.click(screen.getByRole('menuitem', { name: 'dark' }))
    expect(mockSetTheme).toHaveBeenCalledWith('dark')

    fireEvent.click(screen.getByRole('menuitem', { name: 'light' }))
    expect(mockSetTheme).toHaveBeenCalledWith('light')

    fireEvent.click(screen.getByRole('menuitem', { name: 'system' }))
    expect(mockSetTheme).toHaveBeenCalledWith('system')
  })
})
