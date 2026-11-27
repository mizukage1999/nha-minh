import { useState } from 'react';
import { getPalette, PALETTES, setPalette } from '../lib/palette';

export function PalettePicker() {
  const [cur, setCur] = useState(getPalette());
  return (
    <div className="card stack">
      <h2>🎨 Màu giao diện</h2>
      <p className="faint" style={{ margin: 0 }}>Chọn riêng cho thiết bị này.</p>
      <div className="palette-pick">{PALETTES.map((p) => (
        <button key={p.key} className={cur === p.key ? 'on' : ''} aria-pressed={cur === p.key} onClick={() => { setPalette(p.key); setCur(p.key); }}>
          <span className="sw">{p.colors.map((c) => <i key={c} style={{ background: c }} />)}</span><b>{p.name}</b>
        </button>))}</div>
    </div>
  );
}
