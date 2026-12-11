'use client';
import { use } from 'react';
import { Wizard } from '@/components/wizard/wizard';

export default function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Wizard id={id} />;
}
