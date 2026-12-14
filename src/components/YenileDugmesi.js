import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { useLocation } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import { useMobil } from '../hooks/useMediaQuery';

// Alt sekme çubuğunun yüksekliği (KocAltTabBar / OgrenciAltTabBar / VeliAltTabBar ≈ 60px)
const ALT_BAR_YUKSEKLIK = 60;

/** Mesaj ekranlarında yazma alanının gönder düğmesini örtmemek için gizlenir */
export function yenileDugmesiGorunurMu(yol) {
  return !/mesaj/i.test(yol || '');
}

/**
 * Her panelde sağ altta duran "Sayfayı yenile" düğmesi. Ana ekrana eklenen
 * uygulamada tarayıcının yenile tuşu olmadığı için eklendi.
 */
export default function YenileDugmesi({ yenile = () => window.location.reload() }) {
  const { s } = useTheme();
  const mobil = useMobil();
  const { pathname } = useLocation();
  const [donuyor, setDonuyor] = useState(false);
  const [uzerinde, setUzerinde] = useState(false);

  if (!yenileDugmesiGorunurMu(pathname)) return null;

  const tikla = () => {
    if (donuyor) return;
    setDonuyor(true);
    // Dönüşün görünmesi için kısa bir an bekleyip yenile
    window.setTimeout(yenile, 350);
  };

  return (
    <button
      type="button"
      onClick={tikla}
      onMouseEnter={() => setUzerinde(true)}
      onMouseLeave={() => setUzerinde(false)}
      aria-label="Sayfayı yenile"
      title="Sayfayı yenile"
      disabled={donuyor}
      style={{
        position: 'fixed',
        right: mobil ? 14 : 24,
        bottom: mobil ? `calc(${ALT_BAR_YUKSEKLIK + 14}px + env(safe-area-inset-bottom))` : 24,
        zIndex: 140,
        width: mobil ? 42 : 44,
        height: mobil ? 42 : 44,
        borderRadius: '50%',
        border: `1px solid ${s.border}`,
        background: s.surface,
        color: uzerinde ? s.accent : s.text2,
        boxShadow: '0 4px 14px rgba(15,23,42,0.12)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: donuyor ? 'default' : 'pointer',
        padding: 0,
        transition: 'color .15s ease, transform .15s ease, box-shadow .15s ease',
        transform: uzerinde && !donuyor ? 'translateY(-1px)' : 'none',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          transition: 'transform .35s ease',
          transform: donuyor ? 'rotate(360deg)' : 'none',
        }}
      >
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <polyline points="21 3 21 9 15 9" />
      </svg>
    </button>
  );
}

YenileDugmesi.propTypes = {
  yenile: PropTypes.func,
};
