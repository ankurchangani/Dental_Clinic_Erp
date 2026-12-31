'use client'

import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { mergeRefs, useButtonHoverAnimation } from '@/lib/gsap'

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-lg text-sm font-medium ring-offset-background transition-[color,background-color,border-color,box-shadow,opacity,filter] duration-200 ease-out focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-xs hover:bg-[hsl(var(--primary-dark))] hover:shadow-sm',
        destructive:
          'bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90 hover:shadow-sm',
        outline:
          'border border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/60 hover:text-accent-foreground hover:shadow-xs',
        secondary:
          'bg-secondary text-secondary-foreground border border-transparent hover:border-primary/20 hover:bg-secondary/80 hover:shadow-xs',
        ghost:
          'hover:bg-accent/70 hover:text-accent-foreground [&_svg:not(.animate-spin):not([data-theme-icon])]:transition-transform [&_svg:not(.animate-spin):not([data-theme-icon])]:duration-200 hover:[&_svg:not(.animate-spin):not([data-theme-icon])]:scale-105',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-lg px-3',
        lg: 'h-11 rounded-lg px-8',
        icon: 'h-10 w-10 hover:shadow-xs hover:[&_svg:not(.animate-spin):not([data-theme-icon])]:scale-110',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      disabled,
      onPointerEnter,
      onPointerDown,
      onPointerUp,
      onPointerCancel,
      onMouseEnter,
      onMouseLeave,
      onMouseDown,
      onMouseUp,
      onBlur,
      ...props
    },
    ref
  ) => {
    const Comp = asChild ? Slot : 'button'
    const { elementRef, eventHandlers } = useButtonHoverAnimation<HTMLButtonElement>({
      enabled: variant !== 'link',
      disabled: Boolean(disabled),
      onPointerEnter,
      onPointerDown,
      onPointerUp,
      onPointerCancel,
      onMouseEnter,
      onMouseLeave,
      onMouseDown,
      onMouseUp,
      onBlur,
    })

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={mergeRefs(ref, elementRef)}
        disabled={disabled}
        {...eventHandlers}
        {...props}
      />
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
