'use client'

import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { mergeRefs, useButtonHoverAnimation } from '@/lib/gsap'

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-[color,background-color,border-color,box-shadow,opacity,filter] duration-200 ease-out focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 hover:brightness-[1.04] hover:shadow-md',
        destructive:
          'bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90 hover:brightness-[1.04] hover:shadow-md',
        outline:
          'border border-input bg-background hover:border-primary/40 hover:bg-accent hover:text-accent-foreground hover:shadow-xs',
        secondary:
          'bg-secondary text-secondary-foreground border border-transparent hover:border-primary/25 hover:bg-secondary/80 hover:shadow-xs',
        ghost:
          'hover:bg-accent hover:text-accent-foreground [&_svg:not(.animate-spin)]:transition-transform [&_svg:not(.animate-spin)]:duration-200 hover:[&_svg:not(.animate-spin)]:scale-105',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-md px-3',
        lg: 'h-11 rounded-md px-8',
        icon: 'h-10 w-10 hover:shadow-xs hover:[&_svg:not(.animate-spin)]:scale-110',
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
