import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, waitFor, within } from '@testing-library/react';
import React from 'react';
import { onSnapshot } from 'firebase/firestore';
import { makeLead } from './factories';
import { kademeNormalize, leadNormalize, bekleyenSaat, yanitGecikti } from '../admin/crm/crmUtils';
import { KADEMELER, KADEME_RENK, ESKI_KADEME_ESLESME } from '../admin/crm/crmSabitleri';
import LeadKarti from '../admin/crm/LeadKarti';
import { BOŞ_FORM, Alan, Toggle } from '../admin/crm/LeadEkleAlanlari';
import LeadEkleModal from '../admin/crm/LeadEkleModal';
import useCrm from '../admin/crm/useCrm';

const mockS = new Proxy({}, { get: () => '#ccc' });
const SIMDI = new Date('2026-12-11T12:00:00+03:00');

describe('crmSabitleri — satış aşamaları', () => {
  it('her aşamanın bir rengi var', () => {
    KADEMELER.forEach(k => expect(KADEME_RENK[k]).toBeTruthy());
  });

  it('eski kademelerin hepsi yeni listedeki bir aşamaya eşlenir', () => {
    Object.values(ESKI_KADEME_ESLESME).forEach(k => expect(KADEMELER).toContain(k));
  });
});

describe('kademeNormalize', () => {
  it.each([
    ['Dönüş Yapıldı', 'Arandı'],
    ['Mesaj Gönderildi', 'Arandı'],
    ['WhatsApp', 'Arandı'],
    ['Telefon Görüşmesi', 'Tanışma Yapıldı'],
    ['Teklif Verildi', 'Teklif Verildi'],
    ['Kazanıldı', 'Kazanıldı'],
  ])('%s → %s', (eski, yeni) => {
    expect(kademeNormalize(eski)).toBe(yeni);
  });

  it('boş kademe Yeni Talep sayılır', () => {
    expect(kademeNormalize(undefined)).toBe('Yeni Talep');
  });

  it('leadNormalize diğer alanları korur', () => {
    const l = leadNormalize(makeLead({ kademe: 'WhatsApp' }));
    expect(l.kademe).toBe('Arandı');
    expect(l.adSoyad).toBe('Test Veli');
  });
});

describe('bekleyenSaat / yanitGecikti', () => {
  it('Yeni Talep için geçen saati hesaplar', () => {
    const lead = makeLead({ kademe: 'Yeni Talep' }); // 08:00 → 12:00
    expect(bekleyenSaat(lead, SIMDI)).toBe(4);
    expect(yanitGecikti(lead, SIMDI)).toBe(true);
  });

  it('2 saatten azsa gecikme yok', () => {
    const lead = makeLead({
      kademe: 'Yeni Talep',
      olusturmaTarihi: new Date('2026-12-11T11:30:00+03:00'),
    });
    expect(yanitGecikti(lead, SIMDI)).toBe(false);
  });

  it('arandıysa süre sayılmaz', () => {
    expect(bekleyenSaat(makeLead({ kademe: 'Arandı' }), SIMDI)).toBeNull();
  });

  it('Firestore Timestamp (toDate) okunur', () => {
    const lead = makeLead({
      kademe: 'Yeni Talep',
      olusturmaTarihi: { toDate: () => new Date('2026-12-11T09:00:00+03:00') },
    });
    expect(bekleyenSaat(lead, SIMDI)).toBe(3);
  });

  it('geçersiz tarihte null döner', () => {
    expect(
      bekleyenSaat(makeLead({ kademe: 'Yeni Talep', olusturmaTarihi: 'x' }), SIMDI)
    ).toBeNull();
  });
});

describe('LeadKarti', () => {
  afterEach(() => vi.useRealTimers());

  it('web formundan gelen geciken talepte etiket ve uyarı gösterir', () => {
    vi.useFakeTimers();
    vi.setSystemTime(SIMDI);
    render(
      <LeadKarti
        lead={makeLead({ kademe: 'Yeni Talep', kanal: 'web' })}
        onDetay={vi.fn()}
        s={mockS}
      />
    );
    expect(screen.getByText('🌐 Web formu')).toBeInTheDocument();
    expect(screen.getByText(/4 saattir aranmadı/)).toBeInTheDocument();
  });

  it('elle girilmiş, aranmış lead için uyarı göstermez', () => {
    render(<LeadKarti lead={makeLead()} onDetay={vi.fn()} s={mockS} />);
    expect(screen.queryByText('🌐 Web formu')).toBeNull();
    expect(screen.queryByText(/aranmadı/)).toBeNull();
  });
});

describe('LeadEkleAlanlari', () => {
  it('elle eklenen lead varsayılan olarak Arandı aşamasında başlar', () => {
    expect(BOŞ_FORM.kademe).toBe('Arandı');
    expect(KADEMELER).toContain(BOŞ_FORM.kademe);
  });

  it('Alan etiketi ve içeriği render eder', () => {
    render(
      <Alan label="Telefon">
        <input aria-label="tel" />
      </Alan>
    );
    expect(screen.getByText('Telefon')).toBeInTheDocument();
    expect(screen.getByLabelText('tel')).toBeInTheDocument();
  });

  it('Toggle seçimi onChange ile bildirir', () => {
    const onChange = vi.fn();
    render(<Toggle value="Veli" options={['Veli', 'Öğrenci']} onChange={onChange} s={mockS} />);
    fireEvent.click(screen.getByText('Öğrenci'));
    expect(onChange).toHaveBeenCalledWith('Öğrenci');
  });
});

describe('SINAV_TIPLERI', () => {
  it('web sitesinin Maarif segmenti CRM sınav tiplerinde var', async () => {
    const { SINAV_TIPLERI } = await import('../admin/crm/crmSabitleri');
    expect(SINAV_TIPLERI).toContain('Maarif');
  });
});

// Firestore dokümanı: kimlik veride değil, doküman üzerinde durur
const snapDoc = (id, { id: _id, ...veri }) => ({ id, data: () => veri });

describe('useCrm', () => {
  it("Firestore'daki eski aşamaları okurken yeni aşamalara çevirir", async () => {
    vi.mocked(onSnapshot).mockImplementationOnce((_q, onNext) => {
      onNext({
        docs: [
          snapDoc('a', makeLead({ kademe: 'WhatsApp' })),
          snapDoc('b', makeLead({ kademe: 'Telefon Görüşmesi' })),
          snapDoc('c', makeLead({ kademe: 'Yeni Talep', kanal: 'web' })),
        ],
      });
      return () => {};
    });
    const { result } = renderHook(() => useCrm());
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.leads.map(l => [l.id, l.kademe])).toEqual([
      ['a', 'Arandı'],
      ['b', 'Tanışma Yapıldı'],
      ['c', 'Yeni Talep'],
    ]);
  });
});

describe('LeadEkleModal', () => {
  const sorumlular = [{ id: 'f1', label: 'Finans Ayşe' }];
  const ac = props =>
    render(
      <LeadEkleModal
        onKaydet={vi.fn(() => Promise.resolve())}
        onKapat={vi.fn()}
        sorumlular={sorumlular}
        s={mockS}
        {...props}
      />
    );

  it('aşama seçicisi Arandı ile açılır ve yeni aşamaların hepsini listeler', () => {
    ac();
    expect(screen.getByText('Yeni Lead')).toBeInTheDocument();
    const kademeSecici = screen.getByDisplayValue('Arandı');
    const secenekler = within(kademeSecici)
      .getAllByRole('option')
      .map(o => o.textContent);
    expect(secenekler).toEqual(KADEMELER);
  });

  it('ad ve telefon girilmeden kaydetmez; girilince kaydedip kapanır', async () => {
    const onKaydet = vi.fn(() => Promise.resolve());
    const onKapat = vi.fn();
    ac({ onKaydet, onKapat });
    expect(screen.getByText('Kaydet').closest('button')).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Ad Soyad'), {
      target: { value: 'Ayşe Yılmaz' },
    });
    fireEvent.change(screen.getByPlaceholderText('05xx xxx xx xx'), {
      target: { value: '05551234567' },
    });
    fireEvent.click(screen.getByText('Kaydet'));
    await waitFor(() => expect(onKapat).toHaveBeenCalled());
    expect(onKaydet).toHaveBeenCalledWith(
      expect.objectContaining({ adSoyad: 'Ayşe Yılmaz', telefon: '05551234567', kademe: 'Arandı' })
    );
  });
});
