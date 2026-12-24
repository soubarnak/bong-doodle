import { cn } from '@/lib/utils'

const SOURCE_REPO_URL = 'https://github.com/Bongbetic/bong-doodle'

/**
 * AGPL-3.0 modified-version notice and source repository link for bong-doodle.
 */
export function BrandSourceLink({ className }: { className?: string }) {
  return (
    <a
      href={SOURCE_REPO_URL}
      target="_blank"
      rel="noreferrer"
      className={cn('text-micro leading-tight text-ink-faint transition-colors hover:text-ink', className)}
    >
      bong-doodle — modified from Doop, Dec 2026
    </a>
  )
}
