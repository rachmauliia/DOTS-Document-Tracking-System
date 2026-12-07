'use client';
import React, { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useDots } from '../ctx';
import { DocsView, PageHeader, Tbar, useDocFilters } from '../ui';

export default function TrackingPage() {
  const { docs } = useDots();
  const sp = useSearchParams();
  const F = useDocFilters(sp.get('status') || '');
  const status = sp.get('status') || '';
  useEffect(() => { F.setF(status); F.setPg(1); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageHeader page="tracking" />
      <Tbar F={F} />
      <div id="list"><DocsView D={F.apply(docs)} pg={F.pg} setPg={F.setPg} /></div>
    </>
  );
}
