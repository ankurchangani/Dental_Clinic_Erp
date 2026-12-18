# DentalERP — Test Plan

## 1. Overview

This document outlines the testing strategy and test suites for **DentalERP**, covering unit, API integration, component, end-to-end, security, performance, and accessibility verification using **Vitest** and **Playwright**.

## 2. Functional Testing

- **Unit Tests (`tests/unit/`)**: Pure utility functions, formatting (`i18n-format`, `tax`, `billing-utils`, `appointment-utils`, `treatment-utils`), auth helpers, storage drivers, and GSAP/motion utilities.
- **API Integration Tests (`tests/api/`, `tests/api-validation/`, `tests/comprehensive/`)**: Next.js API route handlers tested with mocked Prisma (`tests/__mocks__/prisma.ts`) and session guards across patients, appointments, billing, invoices, staff, treatments, inventory, lab orders, CRM, and portal endpoints.
- **Component & Smoke Tests (`tests/components/`, `tests/smoke/`)**: React Testing Library component rendering, form validation, dashboard shell, navigation, and page-level smoke tests.
- **End-to-End Tests (`tests/e2e/`)**: Playwright specs running across Chromium, Firefox, WebKit, Edge, and mobile viewports (`playwright.config.ts`).

## 3. Security Testing

- **Authentication & Authorization (`tests/security/`, `tests/comprehensive/rbac.comprehensive.test.ts`)**: Role-based access control (`ADMIN`, `DOCTOR`, `RECEPTIONIST`, `LAB_TECH`, `ACCOUNTANT`), password policy enforcement, session checks, staff privacy redaction (`tests/api/staff-privacy.test.ts`), HTTPS enforcement (`tests/security/https-enforcement.test.ts`), and input sanitization.

## 4. Performance Testing

- **Performance & Bundle Checks (`tests/performance/`)**: Query patterns, pagination boundaries, component render efficiency, and build/asset checks.
- **Compatibility & Resilience (`tests/compatibility/`)**: Viewport responsiveness, browser compatibility, and network error handling.

## 5. Accessibility Testing

- **WCAG 2.1 AA (`tests/accessibility/`)**: Automated `axe-core` / `vitest-axe` audits, keyboard navigation, ARIA attributes, focus management, and reduced-motion compliance.

## 6. CI Execution

- Automated checks run in GitHub Actions (`.github/workflows/ci.yml` and `.github/workflows/e2e.yml`): TypeScript type check (`tsc --noEmit`), ESLint (`eslint .`), Prettier (`prettier --check .`), Vitest coverage (`vitest run --coverage`), production Next.js build, and Playwright E2E tests.
