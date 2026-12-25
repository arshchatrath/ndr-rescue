import { ImageResponse } from 'next/og';

export const alt = 'NDR Rescue: failed deliveries, rebooked over chat', size = { width: 1200, height: 630 }, contentType = 'image/png';
export default function Image() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: '#06352b', color: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 40 }}><div style={{ width: 56, height: 56, borderRadius: 14, background: '#f4b63f' }} />NDR Rescue</div>
      <div style={{ display: 'flex', fontSize: 104, lineHeight: 1, letterSpacing: '-0.04em', maxWidth: 940 }}>Failed deliveries, rebooked over chat</div>
      <div style={{ display: 'flex', fontSize: 34, color: '#cfe0da' }}>In English, Hindi, Hinglish and Tamil</div>
    </div>, size);
}
