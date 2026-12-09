'use client';
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { DocsView, PageHeader, RowBtns, Tbar, useDocFilters } from '../ui';
import { TABF, TABS } from '../../lib/shared';

const HINT: Record<string, string> = {
  ambil: 'Pilih kurir dari master kurir. Dokumen langsung diantar, tanpa konfirmasi ulang.',
  antar: 'Serahkan dengan bukti, atau catat alasan jika belum diterima.',
  kendala: 'Catat alasan. Status tetap Menunggu.',
  pantau: 'Pantau sampai penerima konfirmasi.',
  konfirmasi: 'Konfirmasi hanya tersedia setelah kurir mencatat dokumen telah diserahkan kepada Anda.',
};
const TYPES: Record<string, string[]> = { ambil: ['pickup'], antar: ['deliver', 'issue'], kendala: ['issue'], pantau: [], konfirmasi: ['confirm'] };

export default function HandoverPage() {
  const { me, docs } = useDots();
  const T = TABS[me.role], sp = useSearchParams();
  const want = sp.get('tab');
  const [tab, setTab] = useState(want && T.some(t => t[0] === want) ? want : T[0][0]);
  const F = useDocFilters();
  useEffect(() => { if (want && T.some(t => t[0] === want)) setTab(want); }, [want]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = docs.filter(d => TABF[tab](d, me));
  return (
    <>
      <PageHeader page="handover" />
      <div className="tabs">{T.map(t => (
        <a key={t[0]} className={tab === t[0] ? 'on' : ''} onClick={() => { setTab(t[0]); F.setQ(''); F.setPg(1); }}>{t[1]}<em>{docs.filter(d => TABF[t[0]](d, me)).length}</em></a>))}</div>
      <div className="how">{ic('info')}<span>{HINT[tab]}</span></div>
      <Tbar F={F} />
      <div id="list"><DocsView D={F.apply(base)} btns={d => <RowBtns d={d} types={TYPES[tab]} />} pg={F.pg} setPg={F.setPg} /></div>
    </>
  );
}
