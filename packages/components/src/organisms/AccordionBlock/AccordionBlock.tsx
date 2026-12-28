import clsx from 'clsx'

import { Container } from '../../atoms/Container/Container'
import type { ContainerProps } from '../../atoms/Container/Container'
import { Icon } from '../../atoms/Icon/Icon'
import { Markdown } from '../../molecules/Markdown/Markdown'
import { SectionHeader } from '../../molecules/SectionHeader/SectionHeader'
import type { SectionHeaderProps } from '../../molecules/SectionHeader/SectionHeader'
import styles from './AccordionBlock.module.css'

export type AccordionBlockItem = {
  title: string
  content: string
}

export type AccordionBlockProps = {
  items: AccordionBlockItem[]
  sectionHeader?: Omit<SectionHeaderProps, 'className'>
  maxWidth?: ContainerProps['maxWidth']
  gutter?: ContainerProps['gutter']
  /** Padding above and below the section, in px. Ignored when bare. */
  verticalPadding?: number
  backgroundColor?: 'primary' | 'secondary' | 'tertiary' | 'light' | 'dark' | 'black' | 'white'
  /** Removes the section and container when the parent already provides layout. */
  bare?: boolean
  localeBasePath?: string
  className?: string
}

/** A group of independently expandable, native disclosure elements. */
export function AccordionBlock({
  items,
  sectionHeader,
  maxWidth = 'default',
  gutter = false,
  verticalPadding,
  backgroundColor,
  bare = false,
  localeBasePath = '',
  className,
}: AccordionBlockProps) {
  const content = (
    <>
      <SectionHeader {...(sectionHeader ?? {})} />
      <div className={styles.items}>
        {items.map((item, index) => (
          <details className={styles.item} key={index}>
            <summary className={styles.summary}>
              <span>{item.title}</span>
              <Icon name="chevron-down" className={styles.icon ?? ''} />
            </summary>
            <Markdown
              className={styles.content ?? ''}
              content={item.content}
              localeBasePath={localeBasePath}
            />
          </details>
        ))}
      </div>
    </>
  )

  if (bare) {
    return <div className={clsx('AccordionBlock', styles.bare, className)}>{content}</div>
  }

  const cssVars: Record<string, string> | undefined =
    verticalPadding != null ? { '--accordion-block-padding-y': `${verticalPadding}px` } : undefined

  return (
    <section
      className={clsx('AccordionBlock', styles.root, className)}
      data-background-color={backgroundColor}
      style={cssVars}
    >
      <Container className={styles.container ?? ''} maxWidth={maxWidth} gutter={gutter}>
        {content}
      </Container>
    </section>
  )
}
