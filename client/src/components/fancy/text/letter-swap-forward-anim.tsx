"use client"

import { useState } from "react"
import {
  AnimationOptions,
  motion,
  stagger,
  useAnimate,
  useReducedMotion,
} from "motion/react"

import { cn } from "@/lib/utils"

interface TextProps {
  label: string
  reverse?: boolean
  transition?: AnimationOptions
  staggerDuration?: number
  staggerFrom?: "first" | "last" | "center" | number
  className?: string
  onClick?: () => void
}

const LetterSwapForward = ({
  label,
  reverse = true,
  transition = {
    type: "spring",
    duration: 0.7,
  },
  staggerDuration = 0.03,
  staggerFrom = "first",
  className,
  onClick,
  ...props
}: TextProps) => {
  const [scope, animate] = useAnimate()
  const [blocked, setBlocked] = useState(false)
  const shouldReduceMotion = useReducedMotion()

  const hoverStart = () => {
    if (shouldReduceMotion || blocked) return

    setBlocked(true)

    const mergeTransition = (baseTransition: AnimationOptions) => ({
      ...baseTransition,
      delay: stagger(staggerDuration, {
        from: staggerFrom,
      }),
    })

    const exitY = reverse ? "100%" : "-100%"
    const entryStartY = reverse ? "-100%" : "100%"

    animate(".letter", { y: exitY }, mergeTransition(transition)).then(() => {
      animate(".letter", { y: "0%" }, { duration: 0 }).then(() => {
        setBlocked(false)
      })
    })

    animate(
      ".letter-secondary",
      { y: "0%" },
      mergeTransition(transition)
    ).then(() => {
      animate(".letter-secondary", { y: entryStartY }, { duration: 0 })
    })
  }

  return (
    <span
      className={cn(
        "relative flex items-center justify-center overflow-hidden",
        className
      )}
      onMouseEnter={hoverStart}
      onClick={onClick}
      ref={scope}
      {...props}
    >
      <span className="sr-only">{label}</span>

      {label.split("").map((letter: string, i: number) => {
        return (
          <span
            className="relative flex whitespace-pre"
            key={i}
            aria-hidden={true}
          >
            <motion.span className="letter relative" initial={{ y: "0%" }}>
              {letter}
            </motion.span>
            <motion.span
              className="letter-secondary absolute inset-0"
              initial={{ y: reverse ? "-100%" : "100%" }}
            >
              {letter}
            </motion.span>
          </span>
        )
      })}
    </span>
  )
}

export default LetterSwapForward
