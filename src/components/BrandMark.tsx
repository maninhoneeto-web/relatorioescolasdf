import React from 'react';

interface BrandMarkProps {
  size?: number;
  variant?: 'light' | 'dark';
  className?: string;
}

/**
 * Original geometric institutional emblem for RELATÓRIO 360 DF:
 * Represents 360-degree monitoring coverage, network nodes, and system integration.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 36,
  variant = 'dark',
  className = '',
}) => {
  const outerStroke = variant === 'light' ? '#E2E8F0' : '#0B1E36';
  const accentStroke = variant === 'light' ? '#60A5FA' : '#1D5FD6';
  const centerFill = variant === 'light' ? '#93C5FD' : '#1D5FD6';
  const nodeFill = variant === 'light' ? '#FFFFFF' : '#0B1E36';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Outer 360 segmented optical ring */}
      <circle
        cx="24"
        cy="24"
        r="20"
        stroke={outerStroke}
        strokeWidth="2.2"
        strokeDasharray="24 6 24 6"
      />
      {/* Inner integration octagon / frame */}
      <polygon
        points="24,8 37.8,16 37.8,32 24,40 10.2,32 10.2,16"
        stroke={accentStroke}
        strokeWidth="1.8"
        fill="none"
      />
      {/* Interconnected crosslines */}
      <line x1="24" y1="8" x2="24" y2="18" stroke={accentStroke} strokeWidth="1.5" />
      <line x1="24" y1="30" x2="24" y2="40" stroke={accentStroke} strokeWidth="1.5" />
      <line x1="10.2" y1="16" x2="18.8" y2="21" stroke={accentStroke} strokeWidth="1.5" />
      <line x1="29.2" y1="27" x2="37.8" y2="32" stroke={accentStroke} strokeWidth="1.5" />
      <line x1="37.8" y1="16" x2="29.2" y2="21" stroke={accentStroke} strokeWidth="1.5" />
      <line x1="18.8" y1="27" x2="10.2" y2="32" stroke={accentStroke} strokeWidth="1.5" />
      {/* Central optical hub */}
      <circle cx="24" cy="24" r="6" stroke={outerStroke} strokeWidth="2" fill="none" />
      <circle cx="24" cy="24" r="2.6" fill={centerFill} />
      {/* Perimeter network nodes */}
      <circle cx="24" cy="8" r="2.1" fill={nodeFill} stroke={accentStroke} strokeWidth="1.2" />
      <circle cx="37.8" cy="16" r="2.1" fill={nodeFill} stroke={accentStroke} strokeWidth="1.2" />
      <circle cx="37.8" cy="32" r="2.1" fill={nodeFill} stroke={accentStroke} strokeWidth="1.2" />
      <circle cx="24" cy="40" r="2.1" fill={nodeFill} stroke={accentStroke} strokeWidth="1.2" />
      <circle cx="10.2" cy="32" r="2.1" fill={nodeFill} stroke={accentStroke} strokeWidth="1.2" />
      <circle cx="10.2" cy="16" r="2.1" fill={nodeFill} stroke={accentStroke} strokeWidth="1.2" />
    </svg>
  );
};
