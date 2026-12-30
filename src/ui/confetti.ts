interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  angle: number;
  spin: number;
}

export class ConfettiOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: ConfettiParticle[] = [];
  private rafId = 0;
  private running = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private resize(): void {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  public burst(colors: string[], count = 130): void {
    this.resize();
    const palette =
      colors.length > 0
        ? colors
        : ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#f8fafc'];

    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: -20 - Math.random() * 180,
        vx: (Math.random() - 0.5) * 6,
        vy: 2.8 + Math.random() * 5.2,
        size: 6 + Math.random() * 8,
        color: palette[i % palette.length],
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.22,
      });
    }

    if (!this.running) {
      this.running = true;
      this.loop();
    }
  }

  public stop(): void {
    this.running = false;
    this.particles = [];
    cancelAnimationFrame(this.rafId);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private loop = (): void => {
    if (!this.running) return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    this.particles = this.particles.filter(
      (p) => p.y < this.canvas.height + 40
    );

    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.06;
      p.angle += p.spin;

      this.ctx.save();
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.angle);
      this.ctx.fillStyle = p.color;
      this.ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      this.ctx.restore();
    }

    if (this.particles.length === 0) {
      this.running = false;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
  };
}
