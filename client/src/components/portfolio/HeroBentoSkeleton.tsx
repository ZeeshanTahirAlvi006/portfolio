import React from 'react';

export const HeroBentoSkeleton: React.FC = () => {
  return (
    <section
      id="about"
      aria-busy="true"
      aria-label="Loading profile"
      className="relative overflow-x-clip border-b border-rule bg-paper"
    >
      <span role="status" className="sr-only">
        Loading portfolio hero
      </span>

      <div className="mx-auto flex min-h-[100svh] w-full max-w-[1400px] flex-col justify-between px-[var(--gutter)] py-10 sm:py-12 lg:py-16">
        {/* Right-aligned display headline, lead, and CTAs skeleton */}
        <div className="my-auto w-full py-6 lg:ml-auto lg:w-[48%] lg:max-w-[640px] lg:py-8">
          <div className="h-16 w-4/5 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse sm:h-24" />
          <div className="mt-4 h-16 w-3/5 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse sm:h-20" />
          <div className="mt-6 h-6 w-2/3 max-w-[42ch] rounded bg-paper-2 motion-safe:animate-pulse" />
          <div className="mt-8 flex flex-wrap gap-4">
            <div className="h-12 w-48 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse" />
            <div className="h-12 w-36 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse" />
          </div>
        </div>

        {/* Bottom 3-zone hairline bar skeleton */}
        <div className="mt-8 grid grid-cols-1 gap-6 border-t border-rule pt-6 lg:grid-cols-12 lg:items-end">
          <div className="space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-1 items-baseline gap-4">
                <div className="h-8 w-12 rounded bg-paper-2 motion-safe:animate-pulse" />
                <div className="h-6 w-3/5 rounded bg-paper-2 motion-safe:animate-pulse" />
              </div>
              <div className="h-11 w-16 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse" />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="h-4 w-3/4 rounded bg-paper-2 motion-safe:animate-pulse" />
              <div className="h-4 w-20 rounded bg-paper-2 motion-safe:animate-pulse" />
            </div>
          </div>

          <div className="space-y-3 lg:col-span-4 lg:border-l lg:border-rule lg:pl-6">
            <div className="h-4 w-full max-w-[46ch] rounded bg-paper-2 motion-safe:animate-pulse" />
            <div className="flex flex-wrap gap-2">
              <div className="h-6 w-16 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse" />
              <div className="h-6 w-14 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse" />
              <div className="h-6 w-20 rounded-[var(--radius-control)] bg-paper-2 motion-safe:animate-pulse" />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 lg:col-span-3 lg:flex-col lg:items-end lg:border-l lg:border-rule lg:pl-6">
            <div className="h-4 w-36 rounded bg-paper-2 motion-safe:animate-pulse" />
            <div className="h-4 w-44 rounded bg-paper-2 motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    </section>
  );
};
