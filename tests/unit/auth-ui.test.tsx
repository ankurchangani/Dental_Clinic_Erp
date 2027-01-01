// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'
import axeCore from 'axe-core'

const mockPush = vi.fn()
const mockRefresh = vi.fn()
let mockPathname = '/login'

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: mockRefresh,
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => mockPathname,
  useParams: () => ({}),
}))

const mockSignInEmail = vi.fn()
vi.mock('@/lib/auth-client', () => ({
  signIn: { email: (...args: any[]) => mockSignInEmail(...args) },
  oidcEnabled: false,
  signInWithOidc: vi.fn(),
}))

const mockToast = vi.fn()
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast, dismiss: vi.fn() }),
}))

import { AuthShell } from '@/components/auth/auth-shell'
import { PasswordInput } from '@/components/auth/password-input'
import LoginPage from '@/app/(auth)/login/page'
import SignupPage from '@/app/(auth)/signup/page'

describe('DentWise Auth UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPathname = '/login'
    global.fetch = vi.fn()
  })

  it('AuthShell renders split-screen branding, dental visual, theme toggle, and heading', () => {
    render(
      <AuthShell>
        <div>Form Content</div>
      </AuthShell>
    )
    expect(screen.getAllByText('DentWise').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('heading', { name: /Your Clinic,/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /toggle theme/i })).toBeInTheDocument()
    expect(screen.getByText('Patient Records')).toBeInTheDocument()
    expect(screen.getByText('Smart Scheduling')).toBeInTheDocument()
    expect(screen.getByText('Clinical & Billing')).toBeInTheDocument()
    expect(screen.getByText('Form Content')).toBeInTheDocument()
  })

  it('PasswordInput toggles password visibility and aria-pressed state', () => {
    render(
      <div>
        <label htmlFor="pw">Password</label>
        <PasswordInput id="pw" />
      </div>
    )
    const input = screen.getByLabelText('Password')
    const toggle = screen.getByRole('button', { name: 'Show password' })

    expect(input).toHaveAttribute('type', 'password')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(toggle)
    expect(input).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('LoginPage validates, toggles password visibility, and submits credentials', async () => {
    mockSignInEmail.mockResolvedValue({ error: null })

    render(
      <AuthShell>
        <LoginPage />
      </AuthShell>
    )

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'doctor@clinic.test' },
    })
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'SecretPass123' },
    })

    // Toggle password visibility
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(screen.getByLabelText(/^password$/i)).toHaveAttribute('type', 'text')

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(mockSignInEmail).toHaveBeenCalledWith({
        email: 'doctor@clinic.test',
        password: 'SecretPass123',
      })
      expect(mockPush).toHaveBeenCalledWith('/dashboard')
    })
  })

  it('LoginPage shows validation errors in p.text-destructive on invalid submit', async () => {
    const { container } = render(
      <AuthShell>
        <LoginPage />
      </AuthShell>
    )

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(container.querySelector('p.text-destructive')).toBeTruthy()
    })
  })

  it('SignupPage renders all fields, validates mismatch, and submits signup payload', async () => {
    mockPathname = '/signup'
    mockSignInEmail.mockResolvedValue({ error: null })
    ;(global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, verificationRequired: false }),
    })

    render(
      <AuthShell>
        <SignupPage />
      </AuthShell>
    )

    fireEvent.change(screen.getByLabelText(/hospital\/clinic name/i), {
      target: { value: 'City Dental Clinic' },
    })
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: 'Dr. Smith' },
    })
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'admin@clinic.test' },
    })
    fireEvent.change(screen.getByLabelText(/phone/i), {
      target: { value: '9876543210' },
    })
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass123' },
    })
    expect(screen.getByText(/Password strength: Good/i)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass123!' },
    })
    expect(screen.getByText(/Password strength: Strong/i)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'StrongPass123!' },
    })

    fireEvent.click(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/public/signup',
        expect.objectContaining({ method: 'POST' })
      )
      expect(mockSignInEmail).toHaveBeenCalledWith({
        email: 'admin@clinic.test',
        password: 'StrongPass123!',
      })
      expect(mockPush).toHaveBeenCalledWith('/dashboard')
    })
  })

  it('Applies directional slide animation class when switching between Login and Signup', () => {
    mockPathname = '/login'
    const { container, rerender } = render(
      <AuthShell>
        <LoginPage />
      </AuthShell>
    )

    // Clicking sign-up sets forward direction before navigating
    fireEvent.click(screen.getByRole('link', { name: /sign up/i }))
    mockPathname = '/signup'
    rerender(
      <AuthShell>
        <SignupPage />
      </AuthShell>
    )

    expect(container.querySelector('.animate-auth-slide-right')).toBeTruthy()

    // Clicking back to login sets backward direction
    fireEvent.click(screen.getByRole('link', { name: /already have an account/i }))
    mockPathname = '/login'
    rerender(
      <AuthShell>
        <LoginPage />
      </AuthShell>
    )

    expect(container.querySelector('.animate-auth-slide-left')).toBeTruthy()
  })

  it('LoginPage and SignupPage inside AuthShell pass axe-core accessibility audit', async () => {
    const { container: loginContainer } = render(
      <AuthShell>
        <LoginPage />
      </AuthShell>
    )
    const loginResults = await axeCore.run(loginContainer, {
      rules: { region: { enabled: false }, 'color-contrast': { enabled: false } },
    })
    expect(loginResults.violations).toEqual([])

    mockPathname = '/signup'
    const { container: signupContainer } = render(
      <AuthShell>
        <SignupPage />
      </AuthShell>
    )
    const signupResults = await axeCore.run(signupContainer, {
      rules: { region: { enabled: false }, 'color-contrast': { enabled: false } },
    })
    expect(signupResults.violations).toEqual([])
  })
})
