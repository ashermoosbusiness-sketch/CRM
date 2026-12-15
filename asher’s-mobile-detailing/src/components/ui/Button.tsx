import React from 'react';
import { triggerHaptic } from '../../utils/haptics';

export type ButtonVariant = 'primary' | 'tinted' | 'plain' | 'destructive';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  fullWidth = false,
  icon,
  children,
  className = '',
  onClick,
  disabled,
  type = 'button',
  ...rest
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled) {
      triggerHaptic('light');
      onClick?.(e);
    }
  };

  const base =
    'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap shrink-0 select-none transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none';

  const variantClasses: Record<ButtonVariant, string> = {
    primary:
      'h-[50px] px-5 rounded-[12px] bg-[#007AFF] text-white text-[17px] leading-[22px] hover:bg-[#0066D6]',
    tinted:
      'h-[44px] px-4 rounded-[12px] bg-[#007AFF]/12 text-[#007AFF] text-[16px] leading-[21px] hover:bg-[#007AFF]/18',
    plain:
      'min-h-[44px] px-2 rounded-[10px] bg-transparent text-[#007AFF] text-[17px] leading-[22px] font-medium hover:bg-[#007AFF]/8',
    destructive:
      'h-[44px] px-4 rounded-[12px] bg-[#FF3B30]/12 text-[#FF3B30] text-[16px] leading-[21px] hover:bg-[#FF3B30]/18',
  };

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={handleClick}
      className={`${base} ${variantClasses[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
