import React, { useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';

export interface MagneticButtonProps {
  variant?: 'primary' | 'secondary';
  href?: string;
  target?: string;
  rel?: string;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

const MAX_OFFSET = 7;

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  variant = 'primary',
  href,
  target,
  rel,
  onClick,
  type = 'button',
  className = '',
  ariaLabel,
  children,
}) => {
  const ref = useRef<HTMLAnchorElement | HTMLButtonElement | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 260, damping: 20, mass: 0.4 });
  const y = useSpring(rawY, { stiffness: 260, damping: 20, mass: 0.4 });

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (shouldReduceMotion || !ref.current) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    const rect = ref.current.getBoundingClientRect();
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * MAX_OFFSET;
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * MAX_OFFSET;

    rawX.set(Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, dx)));
    rawY.set(Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, dy)));
  };

  const resetPosition = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const variantClasses =
    variant === 'primary'
      ? 'bg-[#DC2626] text-white border border-[#DC2626] hover:bg-[#EF4444] hover:border-[#EF4444]'
      : 'bg-[#141417] text-[#FAFAFA] border border-[#242429] hover:border-[#3F3F46] hover:bg-[#1C1C21]';

  const sharedClasses =
    `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-body font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] ${variantClasses} ${className}`.trim();

  if (href) {
    return (
      <motion.a
        ref={ref as React.RefObject<HTMLAnchorElement>}
        href={href}
        target={target}
        rel={rel}
        aria-label={ariaLabel}
        style={shouldReduceMotion ? undefined : { x, y }}
        whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
        onPointerMove={handlePointerMove}
        onPointerLeave={resetPosition}
        onBlur={resetPosition}
        className={sharedClasses}
      >
        {children}
      </motion.a>
    );
  }

  return (
    <motion.button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type={type}
      onClick={onClick}
      aria-label={ariaLabel}
      style={shouldReduceMotion ? undefined : { x, y }}
      whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPosition}
      onBlur={resetPosition}
      className={sharedClasses}
    >
      {children}
    </motion.button>
  );
};
