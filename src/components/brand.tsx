import Link from 'next/link';
import { productName } from '@/lib/brand';

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true">Р</span>;
}

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label={`${productName}, главная`}>
      <BrandMark /><span>{productName}</span>
    </Link>
  );
}
