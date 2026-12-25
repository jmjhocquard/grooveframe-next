/**
 * Original test images, drawn in code. The covers stress the film differently: dark, saturated, and light. The badge has a
 * transparent surround for die-cut stickers; the mask marks where varnish, foil or relief goes.
 */
export type Cover = 'eclipse' | 'signal' | 'paper' | 'badge' | 'mask';

export function drawCover(cover: Cover, size = 2048): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  // Drawn by the processor: Chromium's graphics card smooths slanting edges in coarse steps.
  const c = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const u = size / 1000;
  c.scale(u, u);
  if (cover === 'eclipse') {
    c.fillStyle = '#0b0c10';
    c.fillRect(0, 0, 1000, 1000);
    const glow = c.createRadialGradient(540, 470, 235, 540, 470, 520);
    glow.addColorStop(0, '#e8b17a');
    glow.addColorStop(0.08, '#a5552f');
    glow.addColorStop(0.35, '#3a1d22');
    glow.addColorStop(1, '#0b0c10');
    c.fillStyle = glow;
    c.fillRect(0, 0, 1000, 1000);
    c.fillStyle = '#08080b';
    c.beginPath();
    c.arc(540, 470, 240, 0, 7);
    c.fill();
    c.fillStyle = '#e9e2d4';
    c.font = '500 46px "Segoe UI", sans-serif';
    c.fillText('Low Tide Orchestra', 70, 890);
    c.font = '300 30px "Segoe UI", sans-serif';
    c.fillText('Ninety Minutes of Shade', 70, 932);
  } else if (cover === 'signal') {
    c.fillStyle = '#c8321f';
    c.fillRect(0, 0, 1000, 1000);
    c.fillStyle = '#f0e4cc';
    for (let i = 0; i < 9; i++) {
      c.beginPath();
      c.arc(1000, 1000, 930 - i * 100, Math.PI, Math.PI * 1.5);
      c.arc(1000, 1000, 880 - i * 100, Math.PI * 1.5, Math.PI, true);
      c.fill();
    }
    c.fillStyle = '#17233a';
    c.font = '800 150px "Segoe UI", sans-serif';
    c.fillText('Signal', 60, 190);
    c.fillText('Garden', 60, 330);
  } else if (cover === 'badge') {
    c.fillStyle = '#17233a';
    c.beginPath();
    for (let i = 0; i < 24; i++) {
      const [r, a] = [i % 2 ? 330 : 470, (i * Math.PI) / 12];
      c.lineTo(500 + r * Math.cos(a), 500 + r * Math.sin(a));
    }
    c.fill();
    c.fillStyle = '#f2c14e';
    c.font = '800 190px "Segoe UI", sans-serif';
    c.textAlign = 'center';
    c.fillText('2×LP', 500, 565);
  } else if (cover === 'mask') {
    c.fillStyle = '#000';
    c.fillRect(0, 0, 1000, 1000);
    c.strokeStyle = c.fillStyle = '#fff';
    c.lineWidth = 26;
    for (const r of [120, 200, 280]) {
      c.beginPath();
      c.arc(500, 430, r, 0, 7);
      c.stroke();
    }
    c.font = '800 110px "Segoe UI", sans-serif';
    c.textAlign = 'center';
    c.fillText('RELIEF', 500, 880);
  } else {
    c.fillStyle = '#ebe6da';
    c.fillRect(0, 0, 1000, 1000);
    // Overlapping cut-paper leaves in flat inks.
    const inks = ['#d9583b', '#2f5d62', '#e2a93b', '#8b3a4a', '#20242c'];
    for (let i = 0; i < 15; i++) {
      c.save();
      c.translate(250 + (i % 5) * 125, 300 + Math.floor(i / 5) * 165);
      c.rotate(((i * 137.5) % 360) * (Math.PI / 180));
      c.fillStyle = inks[(i * 3) % inks.length] as string;
      c.globalAlpha = 0.92;
      c.beginPath();
      c.moveTo(-110, 0);
      c.quadraticCurveTo(0, -70, 110, 0);
      c.quadraticCurveTo(0, 34, -110, 0);
      c.fill();
      c.restore();
    }
    c.fillStyle = '#20242c';
    c.font = '600 40px "Segoe UI", sans-serif';
    c.fillText('Paper Weather', 160, 880);
  }
  return canvas;
}
