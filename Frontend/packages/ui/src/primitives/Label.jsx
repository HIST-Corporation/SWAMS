import { cn } from '../utils/cn.js';

/**
 * Label — a standalone form label (Section 8.9: labels tie to their control).
 * Use `htmlFieldName` (or `htmlFor`) to link it to the input's id. FormField
 * already renders its own label; this is for dialogs that stack a label above
 * a control without the hint/error wrapper.
 *
 * @param {{ htmlFieldName?: string, htmlFor?: string, children: React.ReactNode }} props
 */
export function Label({ htmlFieldName, htmlFor, className, children, ...props }) {
  return (
    <label
      htmlFor={htmlFor ?? htmlFieldName}
      className={cn('text-text text-sm font-medium', className)}
      {...props}
    >
      {children}
    </label>
  );
}
