import { SOURCE_URL } from '../../shared/links'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** The licence's two duties to whoever uses this over a network: say the
 *  software was modified, and offer its source (AGPL-3.0, sections 5 and 13).
 *  Who made the original is in NOTICE. */
export function BrandSourceLink({ className }: { className?: string }) {
  const t = useT()
  return (
    <a
      href={SOURCE_URL}
      target="_blank"
      rel="noreferrer"
      className={cn('text-micro leading-tight text-ink-faint transition-colors hover:text-ink', className)}
    >
      {t('shell.sourceNotice')}
    </a>
  )
}
