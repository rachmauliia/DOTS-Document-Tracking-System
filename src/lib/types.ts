export type Role = 'admin' | 'kurir' | 'penerima';
export type Stage = 'reg' | 'tokurir' | 'kurirok' | 'transit' | 'failed' | 'delivered' | 'done';

export interface Me {
  id: string; user: string; nama: string; role: Role;
  status: 'TKO' | 'TKNO'; dept: string; hp: string; kurirId: string | null;
}
export interface Hist {
  t: string; aksi: string; oleh: string; peran: string; ket: string;
  foto?: string | null; wajah?: string | null;
}
export interface Doc {
  id: string; nama: string; tipe: 'Umum' | 'Rahasia'; jenisId: string; jenis: string;
  pengirim: string; penerima: string; deptTujuan: string; deptAsal: string;
  metode: string; qr: string; status: string; stage: Stage; lokasi: string;
  kurir: string; kurirId: string; alasan: string; catatan: string;
  registeredBy: string; dibuat: string; upd: string; hist: Hist[];
}
export interface Notif { id: string; t: string; judul: string; teks: string; doc: string | null; read: boolean }
export interface Jenis { id: string; nama: string }
export interface KurirM { id: string; nama: string; hp: string; dept?: string; deptId?: string }
export interface Dept { id: string; kode: string; nama: string; label: string; n?: number }
export interface Emp { nama: string; dept: string }
export interface AppState {
  me: Me; docs: Doc[]; notifs: Notif[]; jenis: Jenis[]; kurirs: KurirM[];
  employees: Emp[]; depts: Dept[]; stikers: Record<string, { nama: string; tipe: 'Umum' | 'Rahasia' }>;
}
