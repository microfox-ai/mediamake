import { BadgeCheckIcon, FlagIcon, FlaskConicalIcon, PlusIcon, SproutIcon, StarIcon, type LucideIcon } from 'lucide-react';
import type { ItemTier, Readiness } from '@/lib/catalog/types';
import { cn } from '@/lib/utils';

/**
 * The symbol beside a membership or a level wherever its badge shows: Plus a +, Pro a flag,
 * Cohort a star; Alpha a sprout, Beta a flask, Production a check. Public and Admin have none.
 */
const TIER_ICON: Partial<Record<ItemTier, LucideIcon>> = { plus: PlusIcon, pro: FlagIcon, cohort: StarIcon };
const LEVEL_ICON: Record<Readiness, LucideIcon> = { alpha: SproutIcon, beta: FlaskConicalIcon, ready: BadgeCheckIcon };

export function TierIcon({ tier, className }: { tier: ItemTier; className?: string }) {
  const Icon = TIER_ICON[tier];
  return Icon ? <Icon className={cn('size-3 shrink-0', tier === 'cohort' && 'fill-current', className)} strokeWidth={tier === 'plus' ? 3 : 2} aria-hidden /> : null;
}

export function LevelIcon({ level, className }: { level?: Readiness; className?: string }) {
  const Icon = LEVEL_ICON[level ?? 'beta'];
  return <Icon className={cn('size-3 shrink-0', className)} aria-hidden />;
}
