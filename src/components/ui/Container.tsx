import React from 'react'

export interface ContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  as?: 'div' | 'section' | 'article' | 'header' | 'footer' | 'nav'
  narrow?: boolean
}

/**
 * Centered layout container obeying docs/07-design-system.md (max 1200px, 16px mobile margin)
 * with safe horizontal clearance for desktop FloatingContacts (UX-09 #5).
 */
export function Container({
  as: Component = 'div',
  narrow = false,
  className = '',
  children,
  ...rest
}: ContainerProps) {
  const widthClass = narrow ? 'max-w-article' : 'max-w-container'
  const mergedClass =
    `mx-auto w-full ${widthClass} px-4 sm:px-6 md:pr-[76px] xl:px-10 min-[1380px]:px-6 ${className}`.trim()

  return (
    <Component className={mergedClass} {...rest}>
      {children}
    </Component>
  )
}
