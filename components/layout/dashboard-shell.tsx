'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { Sidebar } from './sidebar'
import { MobileSidebar } from './mobile-sidebar'
import { Header } from './header'
import { SidebarProvider } from './sidebar-context'
import { AIProvider } from '@/components/ai/ai-provider'
import { CommandBar } from '@/components/ai/command-bar'
import { ChatWidget } from '@/components/ai/chat-widget'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { KeyboardShortcutHelp } from '@/components/layout/keyboard-shortcut-help'

interface DashboardShellProps {
  children: React.ReactNode
  user: {
    name: string
    email: string
    role: string
  }
  hospital?: {
    name: string
    plan: string
    logo?: string | null
  }
}

export function DashboardShell({ children, user, hospital }: DashboardShellProps) {
  const pathname = usePathname()

  // Clear any residual window scroll carried over from auth/public routes
  useEffect(() => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0)
    }
  }, [pathname])

  return (
    <AIProvider>
      <SidebarProvider>
        <div data-dashboard-shell="" className="flex h-dvh w-full overflow-hidden">
          {/* Sidebar - hidden on mobile */}
          <aside className="hidden md:flex shrink-0">
            <Sidebar
              role={user.role}
              hospitalName={hospital?.name}
              hospitalLogo={hospital?.logo}
              plan={hospital?.plan}
            />
          </aside>

          {/* Mobile sidebar overlay */}
          <MobileSidebar
            role={user.role}
            hospitalName={hospital?.name}
            hospitalLogo={hospital?.logo}
            plan={hospital?.plan}
          />

          {/* Main content */}
          <div data-dashboard-main className="flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden">
            <Header user={user} />
            <main className="flex-1 min-h-0 overflow-auto bg-background p-4 md:p-6 lg:p-7">
              <Breadcrumb className="mb-4" />
              <div key={pathname} className="animate-fade-in min-w-0">
                {children}
              </div>
            </main>
          </div>
        </div>
      </SidebarProvider>
      <CommandBar />
      <ChatWidget />
      <KeyboardShortcutHelp />
    </AIProvider>
  )
}
