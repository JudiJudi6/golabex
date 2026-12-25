'use client';

import type { ReactNode } from 'react';
import { RequireRole } from '@/components/require-role';

const BREEDER_ONLY = ['BREEDER'] as const;

export default function BreederLayout({ children }: { children: ReactNode }) {
  return <RequireRole roles={BREEDER_ONLY}>{children}</RequireRole>;
}
