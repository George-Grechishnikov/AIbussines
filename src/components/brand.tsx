import Link from 'next/link';
import { MoveUpRight } from 'lucide-react';

export function BrandMark({ size = 21 }: { size?: number }) {
  return <span className="brand-mark" aria-hidden="true"><MoveUpRight size={size} strokeWidth={2.6} /></span>;
}

export function Brand() {
  return <Link href="/" className="brand" aria-label="AI Vector, главная"><BrandMark /> AI Vector</Link>;
}
