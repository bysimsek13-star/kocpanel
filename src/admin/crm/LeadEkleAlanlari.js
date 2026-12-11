// LeadEkleModal form sabitleri ve küçük alan bileşenleri
import React from 'react';
import PropTypes from 'prop-types';

export const BOŞ_FORM = {
  adSoyad: '',
  telefon: '',
  email: '',
  basvuran: 'Veli',
  sinavTipi: 'LGS',
  sinif: '',
  kaynak: 'Diğer',
  armutUcreti: '',
  sorumlu: '',
  kademe: 'Arandı',
  durum: 'Aktif',
  butce: '',
  notlar: '',
};

export const selSt = (s, extra = {}) => ({
  width: '100%',
  padding: '9px 10px',
  background: s.surface2,
  border: `1px solid ${s.border}`,
  borderRadius: 8,
  color: s.text,
  fontSize: 13,
  ...extra,
});

export function Alan({ label, children }) {
  return (
    <div>
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: '#94a3b8',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          marginBottom: 4,
        }}
      >
        {label}
      </div>
      {children}
    </div>
  );
}

export function Toggle({ value, options, onChange, s }) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {options.map(o => (
        <button
          key={o}
          onClick={() => onChange(o)}
          type="button"
          style={{
            flex: 1,
            padding: '7px 0',
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            border: `1px solid ${value === o ? '#6366f1' : s.border}`,
            background: value === o ? '#6366f1' : s.surface2,
            color: value === o ? '#fff' : s.text2,
          }}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

Alan.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

Toggle.propTypes = {
  value: PropTypes.string,
  options: PropTypes.arrayOf(PropTypes.string).isRequired,
  onChange: PropTypes.func.isRequired,
  s: PropTypes.object.isRequired,
};
