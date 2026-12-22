import React, { useEffect, useRef } from 'react';

interface WaveformCanvasProps {
  peaks: number[];
  height?: number;
  progress?: number; // 0..1 playhead position
  trimStart?: number; // 0..1
  trimEnd?: number; // 0..1
  accentColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  onSeek?: (ratio: number) => void;
  className?: string;
  label?: string;
}

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  peaks,
  height = 104,
  progress = 0,
  trimStart,
  trimEnd,
  accentColor = '#8B5CF6',
  secondaryColor = '#3B82F6',
  backgroundColor = 'rgba(17, 17, 24, 0.7)',
  onSeek,
  className = '',
  label,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(120, Math.floor(rect.width));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, width, height);

      // Center hairline
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(0, height / 2 - 0.5, width, 1);

      const safePeaks = peaks.length > 0 ? peaks : Array.from({ length: 80 }, () => 0.04);
      const barCount = safePeaks.length;
      const gap = 2;
      const barWidth = Math.max(1.5, (width - gap * barCount) / barCount);

      const grad = ctx.createLinearGradient(0, 0, width, 0);
      grad.addColorStop(0, accentColor);
      grad.addColorStop(1, secondaryColor);

      const playedGrad = ctx.createLinearGradient(0, 0, width, 0);
      playedGrad.addColorStop(0, '#A78BFA');
      playedGrad.addColorStop(1, '#60A5FA');

      const ts = typeof trimStart === 'number' ? trimStart : 0;
      const te = typeof trimEnd === 'number' ? trimEnd : 1;

      for (let i = 0; i < barCount; i++) {
        const ratio = i / barCount;
        const x = i * (barWidth + gap);
        const amp = Math.max(0.04, Math.min(1, safePeaks[i]));
        const barH = Math.max(3, amp * (height - 16));
        const y = (height - barH) / 2;

        const inTrim = ratio >= ts && ratio <= te;
        if (!inTrim) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
        } else if (progress > 0 && ratio <= progress) {
          ctx.fillStyle = playedGrad;
        } else {
          ctx.fillStyle = grad;
          ctx.globalAlpha = 0.72;
        }
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Trim region markers
      if (typeof trimStart === 'number' && typeof trimEnd === 'number' && (ts > 0.001 || te < 0.999)) {
        ctx.fillStyle = 'rgba(9, 9, 13, 0.55)';
        if (ts > 0) ctx.fillRect(0, 0, ts * width, height);
        if (te < 1) ctx.fillRect(te * width, 0, (1 - te) * width, height);

        ctx.fillStyle = '#3B82F6';
        ctx.fillRect(Math.max(0, ts * width - 1), 0, 2, height);
        ctx.fillRect(Math.min(width - 2, te * width - 1), 0, 2, height);
      }

      // Playhead line
      if (progress > 0 && progress < 1) {
        const px = progress * width;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(px - 1, 0, 2, height);
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(container);
    return () => ro.disconnect();
  }, [peaks, height, progress, trimStart, trimEnd, accentColor, secondaryColor, backgroundColor]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio);
  };

  return (
    <div ref={containerRef} className={`relative w-full overflow-hidden rounded-lg border border-slate-200 dark:border-white/[0.08] ${className}`}>
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        className={`block w-full ${onSeek ? 'cursor-pointer' : ''}`}
        aria-label={label || 'Audio waveform visualization'}
      />
    </div>
  );
};
