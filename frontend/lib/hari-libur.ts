export type HariLibur = {
  nama: string;
  jenis: 'Libur nasional' | 'Cuti bersama';
};

// Mengacu pada SKB 3 Menteri 2026 dan 2027. Perbarui daftar saat SKB tahun
// berikutnya sudah diterbitkan.
export const HARI_LIBUR: Record<string, HariLibur> = {
  '2026-01-01': { nama: 'Tahun Baru 2026 Masehi', jenis: 'Libur nasional' },
  '2026-01-16': { nama: 'Isra Mikraj Nabi Muhammad saw.', jenis: 'Libur nasional' },
  '2026-02-16': { nama: 'Tahun Baru Imlek 2577 Kongzili', jenis: 'Cuti bersama' },
  '2026-02-17': { nama: 'Tahun Baru Imlek 2577 Kongzili', jenis: 'Libur nasional' },
  '2026-03-18': { nama: 'Hari Suci Nyepi (Tahun Baru Saka 1948)', jenis: 'Cuti bersama' },
  '2026-03-19': { nama: 'Hari Suci Nyepi (Tahun Baru Saka 1948)', jenis: 'Libur nasional' },
  '2026-03-20': { nama: 'Idulfitri 1447 H', jenis: 'Cuti bersama' },
  '2026-03-21': { nama: 'Idulfitri 1447 H', jenis: 'Libur nasional' },
  '2026-03-22': { nama: 'Idulfitri 1447 H', jenis: 'Libur nasional' },
  '2026-03-23': { nama: 'Idulfitri 1447 H', jenis: 'Cuti bersama' },
  '2026-03-24': { nama: 'Idulfitri 1447 H', jenis: 'Cuti bersama' },
  '2026-04-03': { nama: 'Wafat Yesus Kristus', jenis: 'Libur nasional' },
  '2026-04-05': { nama: 'Kebangkitan Yesus Kristus (Paskah)', jenis: 'Libur nasional' },
  '2026-05-01': { nama: 'Hari Buruh Internasional', jenis: 'Libur nasional' },
  '2026-05-14': { nama: 'Kenaikan Yesus Kristus', jenis: 'Libur nasional' },
  '2026-05-15': { nama: 'Kenaikan Yesus Kristus', jenis: 'Cuti bersama' },
  '2026-05-27': { nama: 'Iduladha 1447 H', jenis: 'Libur nasional' },
  '2026-05-28': { nama: 'Iduladha 1447 H', jenis: 'Cuti bersama' },
  '2026-05-31': { nama: 'Hari Raya Waisak 2570 BE', jenis: 'Libur nasional' },
  '2026-06-01': { nama: 'Hari Lahir Pancasila', jenis: 'Libur nasional' },
  '2026-06-16': { nama: '1 Muharam Tahun Baru Islam 1448 H', jenis: 'Libur nasional' },
  '2026-08-17': { nama: 'Proklamasi Kemerdekaan', jenis: 'Libur nasional' },
  '2026-08-25': { nama: 'Maulid Nabi Muhammad saw.', jenis: 'Libur nasional' },
  '2026-12-24': { nama: 'Kelahiran Yesus Kristus', jenis: 'Cuti bersama' },
  '2026-12-25': { nama: 'Kelahiran Yesus Kristus', jenis: 'Libur nasional' },

  '2027-01-01': { nama: 'Tahun Baru 2027 Masehi', jenis: 'Libur nasional' },
  '2027-01-05': { nama: 'Isra Mikraj Nabi Muhammad saw.', jenis: 'Libur nasional' },
  '2027-02-05': { nama: 'Tahun Baru Imlek 2578 Kongzili', jenis: 'Cuti bersama' },
  '2027-02-06': { nama: 'Tahun Baru Imlek 2578 Kongzili', jenis: 'Libur nasional' },
  '2027-03-08': { nama: 'Hari Suci Nyepi (Tahun Baru Saka 1949)', jenis: 'Libur nasional' },
  '2027-03-09': { nama: 'Idulfitri 1448 H', jenis: 'Cuti bersama' },
  '2027-03-10': { nama: 'Idulfitri 1448 H', jenis: 'Libur nasional' },
  '2027-03-11': { nama: 'Idulfitri 1448 H', jenis: 'Libur nasional' },
  '2027-03-12': { nama: 'Idulfitri 1448 H', jenis: 'Cuti bersama' },
  '2027-03-15': { nama: 'Idulfitri 1448 H', jenis: 'Cuti bersama' },
  '2027-03-25': { nama: 'Wafat Yesus Kristus', jenis: 'Cuti bersama' },
  '2027-03-26': { nama: 'Wafat Yesus Kristus', jenis: 'Libur nasional' },
  '2027-03-28': { nama: 'Kebangkitan Yesus Kristus (Paskah)', jenis: 'Libur nasional' },
  '2027-05-01': { nama: 'Hari Buruh Internasional', jenis: 'Libur nasional' },
  '2027-05-06': { nama: 'Kenaikan Yesus Kristus', jenis: 'Libur nasional' },
  '2027-05-17': { nama: 'Iduladha 1448 H', jenis: 'Libur nasional' },
  '2027-05-18': { nama: 'Iduladha 1448 H', jenis: 'Cuti bersama' },
  '2027-05-19': { nama: 'Waisak 2571 BE', jenis: 'Cuti bersama' },
  '2027-05-20': { nama: 'Hari Raya Waisak 2571 BE', jenis: 'Libur nasional' },
  '2027-06-01': { nama: 'Hari Lahir Pancasila', jenis: 'Libur nasional' },
  '2027-06-06': { nama: '1 Muharam Tahun Baru Islam 1449 H', jenis: 'Libur nasional' },
  '2027-08-15': { nama: 'Maulid Nabi Muhammad saw.', jenis: 'Libur nasional' },
  '2027-08-17': { nama: 'Proklamasi Kemerdekaan', jenis: 'Libur nasional' },
  '2027-12-24': { nama: 'Kelahiran Yesus Kristus (Natal)', jenis: 'Cuti bersama' },
  '2027-12-25': { nama: 'Kelahiran Yesus Kristus (Natal)', jenis: 'Libur nasional' },
  '2027-12-26': { nama: 'Isra Mikraj Nabi Muhammad saw.', jenis: 'Libur nasional' },
};

const dynamicHolidayDates = new Set<string>();
const builtInHolidayDates: Record<string, HariLibur> = { ...HARI_LIBUR };

export function setHariLiburTambahan(items: Array<{ tanggal: string; nama: string; jenis: HariLibur['jenis'] }>) {
  for (const date of dynamicHolidayDates) {
    if (builtInHolidayDates[date]) HARI_LIBUR[date] = builtInHolidayDates[date];
    else delete HARI_LIBUR[date];
  }
  dynamicHolidayDates.clear();
  for (const item of items) {
    if (!item.tanggal) continue;
    HARI_LIBUR[item.tanggal] = { nama: item.nama, jenis: item.jenis };
    dynamicHolidayDates.add(item.tanggal);
  }
}

export function hariLiburPada(tanggal: string): HariLibur | undefined {
  return HARI_LIBUR[tanggal];
}
