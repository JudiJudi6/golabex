'use client';

import type { ReactNode } from 'react';
import { RequireRole } from '@/components/require-role';

const ADMIN_ONLY = ['ADMIN'] as const;

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RequireRole roles={ADMIN_ONLY}>{children}</RequireRole>;
}
