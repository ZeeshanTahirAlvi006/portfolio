import { ElementType, useMemo, useRef } from "react"
import { motion, useReducedMotion, ValueAnimationTransition } from "motion/react"

import { cn } from "@/lib/utils"

interface UnderlineProps {
  /**
   * The content to be displayed and animated
   */
  children: React.ReactNode

  /**
   * HTML Tag to render the component as
   * @default span
   */
  as?: ElementType

  /**
   * Optional class name for styling
   */
  className?: string

  /**
   * Optional class name for the expanding underline bar
   * @default "bg-accent"
   */
  underlineClassName?: string

  /**
   * Animation transition configuration
   * @default { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
   */
  transition?: ValueAnimationTransition

  /**
   * The color that the text will animate to on hover
   * @default "var(--color-accent-ink)"
   */
  targetTextColor?: string

  /**
   * Initial thickness of the underline as a ratio of the element height
   * @default 0.08
   */
  underlineHeightRatio?: number
}

const UnderlineToBackground = ({
  children,
  as,
  className,
  underlineClassName = "bg-accent",
  transition = { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
  underlineHeightRatio = 0.08,
  targetTextColor = "var(--color-accent-ink)",
  ...props
}: UnderlineProps) => {
  const textRef = useRef<HTMLSpanElement>(null)
  const shouldReduceMotion = useReducedMotion()

  const MotionComponent = useMemo(() => motion.create(as ?? "span"), [as])
  const effectiveTransition = shouldReduceMotion ? { duration: 0 } : transition

  const underlineVariants = {
    initial: {
      scaleY: underlineHeightRatio,
    },
    target: {
      scaleY: 1,
      transition: effectiveTransition,
    },
  }

  const textVariants = {
    initial: {
      color: "currentColor",
    },
    target: {
      color: targetTextColor,
      transition: effectiveTransition,
    },
  }

  return (
    <MotionComponent
      className={cn("relative inline-block cursor-pointer", className)}
      initial="initial"
      whileHover="target"
      whileFocus="target"
      ref={textRef}
      {...props}
    >
      <motion.span
        className={cn(
          "pointer-events-none absolute inset-0 block origin-bottom",
          underlineClassName
        )}
        variants={underlineVariants}
        aria-hidden="true"
      />
      <motion.span variants={textVariants} className="relative text-current">
        {children}
      </motion.span>
    </MotionComponent>
  )
}

UnderlineToBackground.displayName = "UnderlineToBackground"

export default UnderlineToBackground
