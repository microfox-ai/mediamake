import { withBase } from '@/lib/client/base';

/** The MediaMake mark (the brand kit's own SVG, copied from apps/mediamake/public/brand). */
export function LogoMark({ size = 28 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={withBase('/brand/mediamake-mark.svg')} alt="" width={size} height={size} className="shrink-0" style={{ width: size, height: size }} draggable={false} />;
}

/** The MediaMake logo: the mark and the name in the brand typeface (Afacad Flux, bold), followed by this product's name. */
export function Logo({ size = 28, product = true }: { size?: number; product?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="wp-brand inline-flex items-baseline gap-2 leading-none" style={{ fontSize: size * 0.68 }}>
        <span className="font-bold tracking-[-.01em] text-ink">MediaMake</span>
        {product && <><span aria-hidden className="h-[0.8em] w-px self-center bg-line2" /><span className="font-medium text-mute max-sm:hidden">Writepad</span></>}
      </span>
    </span>
  );
}
