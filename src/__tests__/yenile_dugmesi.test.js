import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// setup.js useLocation'ı sabit '/koc' döndürür; burada yolu her test belirler
const konum = { pathname: '/koc' };
vi.mock('react-router-dom', () => ({ useLocation: () => konum }));

vi.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    s: { surface: '#fff', border: '#eee', text2: '#555', accent: '#5B4FE8' },
  }),
}));

import YenileDugmesi, { yenileDugmesiGorunurMu } from '../components/YenileDugmesi';

const ciz = (yol, yenile) => {
  konum.pathname = yol;
  return render(<YenileDugmesi yenile={yenile} />);
};

describe('YenileDugmesi', () => {
  it('panel sayfasında "Sayfayı yenile" düğmesi görünür', () => {
    ciz('/koc/ogrenciler', vi.fn());
    expect(screen.getByRole('button', { name: 'Sayfayı yenile' })).toBeInTheDocument();
  });

  it('dokununca sayfayı bir kez yeniler; ikinci dokunuş yok sayılır', async () => {
    const yenile = vi.fn();
    ciz('/ogrenci', yenile);
    const dugme = screen.getByRole('button', { name: 'Sayfayı yenile' });
    fireEvent.click(dugme);
    fireEvent.click(dugme);
    await waitFor(() => expect(yenile).toHaveBeenCalledTimes(1));
    expect(dugme).toBeDisabled();
  });

  it('mesaj ekranında gönder düğmesini örtmemek için gizlenir', () => {
    const { container } = ciz('/veli/mesajlar', vi.fn());
    expect(container.querySelector('button')).toBeNull();
  });

  it('yenileDugmesiGorunurMu: mesaj yollarında false, diğerlerinde true', () => {
    expect(yenileDugmesiGorunurMu('/koc/mesajlar')).toBe(false);
    expect(yenileDugmesiGorunurMu('/admin')).toBe(true);
    expect(yenileDugmesiGorunurMu(undefined)).toBe(true);
  });
});
