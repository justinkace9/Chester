import React, { useState } from 'react';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function ImageWithFallback({ src, alt, className = '', fallbackTitle }: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#23262F] via-[#1B1D24] to-[#2B211A] border border-[var(--border-hairline)] ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="text-center px-4">
          <svg
            viewBox="0 0 24 24"
            className="w-8 h-8 mx-auto text-[var(--accent-gold)] opacity-80"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M9 3h6l1 4h2v2h-2l1 9H7l1-9H6V7h2l1-4zM5 21h14" />
          </svg>
          {fallbackTitle && (
            <p className="mt-2 text-xs text-[var(--text-muted)]">{fallbackTitle}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
