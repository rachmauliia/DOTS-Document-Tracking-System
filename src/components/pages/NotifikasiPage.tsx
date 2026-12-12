'use client';
import React, { useState } from 'react';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { Empty, PageHeader } from '../ui';
import { rel } from '../../lib/shared';
import type { Notif } from '../../lib/types';

export default function NotifikasiPage() {
  const { st, getDoc, api, refresh, openDetail } = useDots();
  const [nf, setNf] = useState<'all' | 'un'>('all');
  const L = st.notifs, un = L.filter(x => !x.read), rd = L.filter(x => x.read), sh = nf === 'un' ? un : L;
  const I = (x: Notif) => /belum/i.test(x.judul) ? 'alert' : /diterima|selesai/i.test(x.judul) ? 'check' : /perjalanan|kurir|antar/i.test(x.judul) ? 'truck' : 'doc';
  const mark = async (b: any) => { try { await api('POST', '/api/notifs', b); await refresh(); } catch { /* abaikan */ } };
  const row = (x: Notif) => {
    const d = x.doc ? getDoc(x.doc) : null;
    return (
      <div key={x.id} className={`nr ${x.read ? '' : 'un'}`} onClick={() => { if (x.doc) { mark({ id: x.id }); openDetail(x.doc); } else mark({ id: x.id }); }}>
        <div className="ni">{ic(I(x))}</div>
        <div className="nb"><div className="nh"><b>{x.judul}</b><small>{rel(x.t)}</small></div>
          {x.doc && <div className="ndoc"><span className="id">{x.doc}</span>{d && <span className="ntitle">{d.nama}</span>}</div>}</div>
        {x.read ? null : <i className="ud" />}
      </div>
    );
  };
  const grp = (t: string, a: Notif[]) => a.length ? <>{t ? <div className="ng">{t}</div> : null}<div className="ngrid">{a.map(row)}</div></> : null;
  return (
    <>
      <PageHeader page="notifikasi" />
      <div className="tbr">
        <div className="tabs" style={{ margin: 0 }}>
          <a className={nf === 'all' ? 'on' : ''} onClick={() => setNf('all')}>Semua<em>{L.length}</em></a>
          <a className={nf === 'un' ? 'on' : ''} onClick={() => setNf('un')}>Belum dibaca<em>{un.length}</em></a>
        </div>
        {un.length ? <button className="btn o sm" style={{ marginLeft: 'auto' }} onClick={() => mark({ all: true })}>{ic('check')}Tandai semua dibaca</button> : null}
      </div>
      {sh.length ? (nf === 'un' ? grp('', un) : <>{grp('Baru', un)}{grp('Sebelumnya', rd)}</>)
        : <div className="card"><Empty t={nf === 'un' ? 'Tidak ada notifikasi yang belum dibaca' : 'Belum ada notifikasi'} i="bell" /></div>}
    </>
  );
}
