-- Menghapus nomor 085881354496 dari data DOTS (format apa pun: 0858…, 62858…, +62 858-…).
-- Kode aplikasi TIDAK memakai nomor ini (tidak ada di source/konfigurasi); nomor hanya mungkin tersimpan
-- di kolom data users.hp / kurirs.hp pada database Anda. Verifikasi login tidak memakai nomor telepon.
-- Jalankan di Supabase → SQL Editor. Langkah 1 dulu untuk melihat konteksnya, baru langkah 2.

-- 1) PERIKSA: baris mana yang memakai nomor ini
SELECT 'users' AS tabel, id, username, nama, role, hp FROM users
 WHERE regexp_replace(hp, '\D', '', 'g') IN ('085881354496', '6285881354496', '85881354496')
UNION ALL
SELECT 'kurirs', id, NULL, nama, 'kurir', hp FROM kurirs
 WHERE regexp_replace(hp, '\D', '', 'g') IN ('085881354496', '6285881354496', '85881354496');

-- 2) HAPUS (kolom hp NOT NULL DEFAULT '' → dikosongkan, bukan diganti nomor lain).
--    Catatan: kurir wajib punya No. HP di form Master Kurir. Bila baris kurir ikut terhapus nomornya,
--    isi No. HP resmi kurir tersebut lewat menu Master Kurir.
BEGIN;
UPDATE users  SET hp = '' WHERE regexp_replace(hp, '\D', '', 'g') IN ('085881354496', '6285881354496', '85881354496');
UPDATE kurirs SET hp = '' WHERE regexp_replace(hp, '\D', '', 'g') IN ('085881354496', '6285881354496', '85881354496');
COMMIT;
