import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-all duration-200 focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
        secondary:
          'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/85',
        destructive:
          'border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline: 'border-border text-foreground bg-card',
        success: 'border-transparent bg-pastel-mint text-success hover:bg-pastel-mint/85',
        warning: 'border-transparent bg-pastel-amber text-warning hover:bg-pastel-amber/85',
        info: 'border-transparent bg-pastel-blue text-info hover:bg-pastel-blue/85',
        lavender:
          'border-transparent bg-pastel-lavender text-foreground hover:bg-pastel-lavender/85',
        danger: 'border-transparent bg-pastel-coral text-danger hover:bg-pastel-coral/85',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
