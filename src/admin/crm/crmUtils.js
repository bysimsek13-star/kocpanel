// CRM saf yardımcı fonksiyonları
import { ESKI_KADEME_ESLESME, YANIT_HEDEF_SAAT } from './crmSabitleri';

// Eski kademe adlarını yeni satış aşamalarına çevirir
export function kademeNormalize(kademe) {
  if (!kademe) return 'Yeni Talep';
  return ESKI_KADEME_ESLESME[kademe] || kademe;
}

export function leadNormalize(lead) {
  return { ...lead, kademe: kademeNormalize(lead.kademe) };
}

function tarihe(ts) {
  if (!ts) return null;
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}

// 'Yeni Talep' aşamasındaki lead kaç saattir bekliyor? Diğer aşamalarda null.
export function bekleyenSaat(lead, simdi = new Date()) {
  if (kademeNormalize(lead?.kademe) !== 'Yeni Talep') return null;
  const olusturma = tarihe(lead.olusturmaTarihi);
  if (!olusturma) return null;
  return Math.max(0, Math.floor((simdi - olusturma) / 3600000));
}

export function yanitGecikti(lead, simdi = new Date()) {
  const saat = bekleyenSaat(lead, simdi);
  return saat !== null && saat >= YANIT_HEDEF_SAAT;
}
