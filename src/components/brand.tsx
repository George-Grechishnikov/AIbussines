import Link from 'next/link';
import { productName } from '@/lib/brand';
import styles from './brand.module.css';

export function BrandMark() {
  return (
    <svg className={styles.mark} viewBox="0 0 46 42" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.5">
      <g transform="rotate(32 23 21)">
        {[12, 19.3, 26.6, 34].map(x => <ellipse key={x} cx={x} cy="21" rx="8.1" ry="17.4" />)}
      </g>
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className={`brand ${styles.logo}`} aria-label={`${productName}, главная`}>
      <BrandMark /><span>{productName}</span>
    </Link>
  );
}
