import { Share } from 'react-native';
import { BulkInsertType } from '../types/models';

export interface TemplateInfo {
  filename: string;
  headers: string[];
  sampleCsv: string;
  description: string;
}

const TEMPLATES: Record<BulkInsertType, TemplateInfo> = {
  LAB: {
    filename: 'template_laboratorium.csv',
    headers: [
      'nama_lab',
      'gedung',
      'latitude',
      'longitude',
      'radius_meter',
      'toleransi_terlambat_menit',
    ],
    sampleCsv: [
      'nama_lab,gedung,latitude,longitude,radius_meter,toleransi_terlambat_menit',
      'Lab Komputer 1,Gedung IF Lt.2,-7.048291,110.440731,100,15',
      'Lab Jaringan,Gedung IF Lt.3,-7.048054,110.440933,120,10',
    ].join('\n'),
    description: 'Template impor daftar laboratorium per mata kuliah',
  },
  PRAKTIKAN: {
    filename: 'template_praktikan.csv',
    headers: ['nim', 'nama', 'email', 'lab_id'],
    sampleCsv: [
      'nim,nama,email,lab_id',
      '24060124130122,Budi Santoso,budi.santoso@students.undip.ac.id,lab-b',
      '24060124120008,Amelia Aristianti,amelia@students.undip.ac.id,lab-c',
    ].join('\n'),
    description: 'Template impor praktikan ke laboratorium tertentu',
  },
  ASPRAK: {
    filename: 'template_asprak.csv',
    headers: ['nip_nim', 'nama', 'email', 'lab_id'],
    sampleCsv: [
      'nip_nim,nama,email,lab_id',
      '24060124120001,Rizky Saefirdaus,rizky.asprak@lab.ac.id,lab-b',
      '24060124130099,Dina Putri,dina.asprak@lab.ac.id,lab-d',
    ].join('\n'),
    description: 'Template impor asprak ke laboratorium tertentu',
  },
};

export function getTemplateInfo(type: BulkInsertType): TemplateInfo {
  return TEMPLATES[type];
}

/**
 * Mengunduh / membagikan file template CSV terpisah sesuai jenis bulk insert
 */
export async function downloadOrShareTemplate(
  type: BulkInsertType
): Promise<{ shared: boolean; template: TemplateInfo }> {
  const template = TEMPLATES[type];
  try {
    const result = await Share.share({
      title: template.filename,
      message: template.sampleCsv,
    });
    return {
      shared: result.action === Share.sharedAction,
      template,
    };
  } catch {
    return {
      shared: false,
      template,
    };
  }
}
