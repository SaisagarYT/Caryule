import React from 'react';

interface CaruleMarkProps {
  size?: number;
  className?: string;
}

/** Minimal geometric Caryule monogram mark. */
export const CaruleMark: React.FC<CaruleMarkProps> = ({ size = 20, className = '' }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M17.2 7.2A7.2 7.2 0 1 0 17.2 16.8"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <circle cx="17.5" cy="12" r="1.75" fill="currentColor" />
    <circle cx="11.5" cy="12" r="2" fill="currentColor" />
  </svg>
);

export default CaruleMark;
