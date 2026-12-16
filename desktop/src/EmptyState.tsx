/** Adapted from Sudharshan Pani's Flowpane EmptyState, listed on 21st.dev.
 * MIT © 2026 Sudharshan Pani. See docs/design/sources/flowpane-LICENSE.txt. */
import type { ReactNode } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
export interface EmptyStateProps {
 title: ReactNode; description?: ReactNode; icon?: ReactNode; action?: ReactNode;
 headingLevel?: 2 | 3 | 4 | 5 | 6; className?: string;
}
export function EmptyState({title,description,icon,action,headingLevel=3,className=''}:EmptyStateProps) {
 return <VStack gap={3} hAlign="center" className={`empty-state ${className}`}>
  {icon && <VStack className="empty-icon" aria-hidden="true">{icon}</VStack>}
  <Heading level={headingLevel}>{title}</Heading>
  {description && <Text as="p" color="secondary">{description}</Text>}
  {action && <VStack className="empty-state-action">{action}</VStack>}
 </VStack>;
}
