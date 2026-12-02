/**
 * Helper utilities untuk label UI yang ramah pengguna (Sprint 3)
 */

export function getRoleLabel(role?: string | null): string {
  if (!role) return '';
  const labels: Record<string, string> = {
    aslab: 'Asisten Laboratorium (Aslab)',
    asisten: 'Asisten Praktikum',
    praktikan: 'Praktikan',
  };
  return labels[role] ?? role;
}

export function getLabStatusLabel(status?: string | null): string {
  if (!status) return 'Aktif';
  const labels: Record<string, string> = {
    AKTIF: 'Aktif',
    NONAKTIF: 'Nonaktif',
    SEDANG_PRAKTIKUM: 'Sedang Praktikum',
  };
  return labels[status] ?? status;
}

export function getSessionStatusLabel(status?: string | null): string {
  if (!status) return '';
  const labels: Record<string, string> = {
    BELUM_DIBUKA: 'Belum Dibuka',
    BERJALAN: 'Sedang Berlangsung',
    SELESAI: 'Selesai',
  };
  return labels[status] ?? status;
}
