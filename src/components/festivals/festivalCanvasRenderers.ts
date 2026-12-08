import type { FestivalId, UiDecorationLevel } from '@/lib/festivals';

export type FestivalIntensity = 'light' | 'normal' | 'heavy';

export interface FestivalSceneOptions {
  intensity: FestivalIntensity;
  decorationLevel: UiDecorationLevel;
  isMobile: boolean;
  isPlayerRoute: boolean;
}

export interface PointerWind {
  x: number;
  y: number;
}

export interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  spin: number;
  tumblePhase: number;
  tumbleSpeed: number;
  tone: number;
  depth: number;
  kind: 'primary' | 'accent';
}

export interface FireworkSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface FireworkRocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  exploded: boolean;
  sparks: FireworkSpark[];
}

export interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
}

export interface BatEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  wingPhase: number;
  wingSpeed: number;
  alpha: number;
}

export interface MistBand {
  x: number;
  y: number;
  vx: number;
  width: number;
  height: number;
  alpha: number;
  phase: number;
}

export interface FestivalCanvasScene {
  festivalId: FestivalId;
  width: number;
  height: number;
  isMobile: boolean;
  isPlayerRoute: boolean;
  decorationLevel: UiDecorationLevel;
  opacityScale: number;
  particles: AmbientParticle[];
  fireworks: FireworkRocket[];
  shootingStars: ShootingStar[];
  bats: BatEntity[];
  mistBands: MistBand[];
  cooldowns: {
    firework: number;
    star: number;
  };
}

const DEPTH_LAYERS = [0.52, 0.8, 1.08] as const;

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clampAlpha(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function pickOuterMarginX(width: number, isPlayerRoute: boolean): number {
  if (!isPlayerRoute) {
    return randomRange(width * 0.08, width * 0.92);
  }
  return Math.random() < 0.5
    ? randomRange(width * 0.03, width * 0.2)
    : randomRange(width * 0.8, width * 0.97);
}

function createFireworkRocket(
  width: number,
  height: number,
  isPlayerRoute: boolean,
): FireworkRocket {
  const palette = ['#fde047', '#f59e0b', '#38bdf8', '#f8fafc'];
  const color = palette[Math.floor(Math.random() * palette.length)];
  const x = pickOuterMarginX(width, isPlayerRoute);
  const targetY = isPlayerRoute
    ? randomRange(height * 0.06, height * 0.18)
    : randomRange(height * 0.12, height * 0.42);
  return {
    x,
    y: height * randomRange(0.76, 0.94),
    vx: randomRange(-18, 18),
    vy: -randomRange(190, 260),
    targetY,
    color,
    exploded: false,
    sparks: [],
  };
}

function explodeRocket(
  rocket: FireworkRocket,
  decorationLevel: UiDecorationLevel,
): void {
  rocket.exploded = true;
  const sparkCount = decorationLevel === 'festive' ? 22 : 14;
  const subColors = [rocket.color, '#fffbeb', '#7dd3fc'];
  for (let i = 0; i < sparkCount; i++) {
    const angle = (Math.PI * 2 * i) / sparkCount + randomRange(-0.14, 0.14);
    const speed = randomRange(42, 128);
    rocket.sparks.push({
      x: rocket.x,
      y: rocket.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0,
      maxLife: randomRange(0.95, 1.45),
      color: subColors[i % subColors.length],
      size: randomRange(1.4, 2.7),
    });
  }
}

function createShootingStar(
  width: number,
  height: number,
  isPlayerRoute: boolean,
): ShootingStar {
  const fromLeft = Math.random() < 0.65;
  const startX = fromLeft
    ? randomRange(width * 0.05, width * 0.45)
    : randomRange(width * 0.55, width * 0.95);
  const maxY = isPlayerRoute ? height * 0.14 : height * 0.3;
  const dir = fromLeft ? 1 : -1;
  return {
    x: startX,
    y: randomRange(height * 0.04, Math.max(height * 0.06, maxY)),
    vx: dir * randomRange(220, 320),
    vy: randomRange(45, 95),
    length: randomRange(52, 88),
    life: 0,
    maxLife: randomRange(0.75, 1.25),
    color: Math.random() < 0.55 ? '#f9a8d4' : '#c7d2fe',
    alpha: randomRange(0.6, 0.95),
  };
}

function createBat(
  width: number,
  height: number,
  isPlayerRoute: boolean,
): BatEntity {
  const goRight = Math.random() < 0.5;
  const topCap = isPlayerRoute ? height * 0.16 : height * 0.28;
  return {
    x: goRight ? -24 : width + 24,
    y: randomRange(height * 0.06, Math.max(height * 0.08, topCap)),
    vx: (goRight ? 1 : -1) * randomRange(38, 68),
    vy: randomRange(-8, 8),
    size: randomRange(6.5, 10.5),
    wingPhase: randomRange(0, Math.PI * 2),
    wingSpeed: randomRange(8, 12),
    alpha: randomRange(0.32, 0.56),
  };
}

function createMistBand(width: number, height: number): MistBand {
  return {
    x: randomRange(-width * 0.2, width * 0.9),
    y: randomRange(height * 0.07, height * 0.26),
    vx: randomRange(8, 16),
    width: randomRange(150, 260),
    height: randomRange(26, 46),
    alpha: randomRange(0.05, 0.1),
    phase: randomRange(0, Math.PI * 2),
  };
}

function createParticle(
  festivalId: FestivalId,
  width: number,
  height: number,
  index: number,
): AmbientParticle {
  const depth =
    DEPTH_LAYERS[index % DEPTH_LAYERS.length] + randomRange(-0.08, 0.08);
  const upward =
    festivalId === 'spring-festival' || festivalId === 'lantern-festival';
  const kind: 'primary' | 'accent' =
    festivalId === 'christmas' ||
    festivalId === 'spring-festival' ||
    festivalId === 'qixi' ||
    festivalId === 'valentines' ||
    festivalId === 'new-year'
      ? index % 3 === 0
        ? 'accent'
        : 'primary'
      : 'primary';

  let vy = upward ? -randomRange(16, 36) * depth : randomRange(14, 34) * depth;

  if (festivalId === 'valentines' && kind === 'accent') {
    vy = -randomRange(14, 26) * depth;
  } else if (festivalId === 'new-year') {
    vy = -randomRange(18, 34) * depth;
  } else if (festivalId === 'halloween') {
    vy = -randomRange(10, 22) * depth;
  }

  return {
    x: randomRange(0, Math.max(1, width)),
    y: randomRange(0, Math.max(1, height)),
    vx: randomRange(-12, 12) * depth,
    vy,
    size: randomRange(2.4, 5.2) * depth,
    alpha: randomRange(0.28, 0.68),
    phase: randomRange(0, Math.PI * 2),
    spin: randomRange(-1.1, 1.1),
    tumblePhase: randomRange(0, Math.PI * 2),
    tumbleSpeed: randomRange(1.2, 2.8),
    tone: Math.random(),
    depth,
    kind,
  };
}

export function createFestivalScene(
  festivalId: FestivalId,
  width: number,
  height: number,
  options: FestivalSceneOptions,
): FestivalCanvasScene {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const baseCount =
    options.intensity === 'heavy'
      ? 42
      : options.intensity === 'normal'
        ? 28
        : 16;
  const levelMult = options.decorationLevel === 'festive' ? 1.4 : 1.0;
  const mobileMult = options.isMobile ? 0.45 : 1.0;
  const rawCount =
    festivalId === 'lantern-festival'
      ? (baseCount * levelMult * mobileMult) / 2.0
      : baseCount * levelMult * mobileMult;
  const count = Math.max(
    festivalId === 'lantern-festival' ? 6 : 8,
    Math.round(rawCount),
  );

  const opacityScale = options.isPlayerRoute
    ? 0.55
    : options.decorationLevel === 'festive'
      ? 1.12
      : 1.0;

  const particles = Array.from({ length: count }, (_, idx) =>
    createParticle(festivalId, safeWidth, safeHeight, idx),
  );

  const fireworks: FireworkRocket[] = [];
  if (festivalId === 'new-year') {
    const rocketCount = options.decorationLevel === 'festive' ? 2 : 1;
    for (let i = 0; i < rocketCount; i++) {
      fireworks.push(
        createFireworkRocket(safeWidth, safeHeight, options.isPlayerRoute),
      );
    }
  }

  const shootingStars: ShootingStar[] = [];
  if (festivalId === 'qixi') {
    shootingStars.push(
      createShootingStar(safeWidth, safeHeight, options.isPlayerRoute),
    );
  }

  const bats: BatEntity[] = [];
  if (festivalId === 'halloween') {
    const batCount = options.decorationLevel === 'festive' ? 3 : 2;
    for (let i = 0; i < batCount; i++) {
      bats.push(createBat(safeWidth, safeHeight, options.isPlayerRoute));
    }
  }

  const mistBands: MistBand[] = [];
  if (festivalId === 'mid-autumn') {
    const bandCount = options.isMobile ? 2 : 3;
    for (let i = 0; i < bandCount; i++) {
      mistBands.push(createMistBand(safeWidth, safeHeight));
    }
  }

  return {
    festivalId,
    width: safeWidth,
    height: safeHeight,
    isMobile: options.isMobile,
    isPlayerRoute: options.isPlayerRoute,
    decorationLevel: options.decorationLevel,
    opacityScale,
    particles,
    fireworks,
    shootingStars,
    bats,
    mistBands,
    cooldowns: {
      firework: options.decorationLevel === 'festive' ? 1.3 : 2.1,
      star: options.decorationLevel === 'festive' ? 2.0 : 3.2,
    },
  };
}

export function resizeFestivalScene(
  scene: FestivalCanvasScene,
  width: number,
  height: number,
): void {
  scene.width = Math.max(1, width);
  scene.height = Math.max(1, height);
}

export function stepFestivalScene(
  scene: FestivalCanvasScene,
  dt: number,
  nowSec: number,
  pointerWind: PointerWind = { x: 0, y: 0 },
): void {
  const { width, height, festivalId, decorationLevel, isPlayerRoute } = scene;
  const windFactor = 0.65;

  for (const p of scene.particles) {
    const sway = Math.sin(nowSec * 1.45 + p.phase) * 11 * p.depth;
    p.x += (p.vx + sway + pointerWind.x * p.depth * windFactor) * dt;
    p.y += (p.vy + pointerWind.y * p.depth * 0.25) * dt;
    p.tumblePhase += p.tumbleSpeed * dt;

    if (p.vy < 0 && p.y < -32) {
      p.y = height + 26;
      p.x = randomRange(0, width);
    } else if (p.vy >= 0 && p.y > height + 24) {
      p.y = -20;
      p.x = randomRange(0, width);
    }
    if (p.x > width + 28) p.x = -24;
    if (p.x < -28) p.x = width + 24;
  }

  if (festivalId === 'new-year') {
    scene.cooldowns.firework -= dt;
    const maxRockets = decorationLevel === 'festive' ? 3 : 2;
    if (scene.cooldowns.firework <= 0 && scene.fireworks.length < maxRockets) {
      scene.fireworks.push(createFireworkRocket(width, height, isPlayerRoute));
      scene.cooldowns.firework =
        decorationLevel === 'festive'
          ? randomRange(1.0, 1.8)
          : randomRange(1.8, 3.0);
    }

    for (let i = scene.fireworks.length - 1; i >= 0; i--) {
      const rocket = scene.fireworks[i];
      if (!rocket.exploded) {
        rocket.x += rocket.vx * dt;
        rocket.y += rocket.vy * dt;
        if (rocket.y <= rocket.targetY) {
          explodeRocket(rocket, decorationLevel);
        }
      } else {
        let aliveCount = 0;
        for (const spark of rocket.sparks) {
          spark.life += dt;
          if (spark.life >= spark.maxLife) continue;
          aliveCount++;
          spark.vy += 68 * dt;
          spark.vx *= 0.985;
          spark.x += spark.vx * dt;
          spark.y += spark.vy * dt;
        }
        if (aliveCount === 0) {
          scene.fireworks.splice(i, 1);
        }
      }
    }
  }

  if (festivalId === 'qixi') {
    scene.cooldowns.star -= dt;
    const maxStars = decorationLevel === 'festive' ? 3 : 2;
    if (scene.cooldowns.star <= 0 && scene.shootingStars.length < maxStars) {
      scene.shootingStars.push(
        createShootingStar(width, height, isPlayerRoute),
      );
      scene.cooldowns.star =
        decorationLevel === 'festive'
          ? randomRange(1.6, 2.8)
          : randomRange(2.6, 4.4);
    }

    for (let i = scene.shootingStars.length - 1; i >= 0; i--) {
      const star = scene.shootingStars[i];
      star.life += dt;
      star.x += star.vx * dt;
      star.y += star.vy * dt;
      if (star.life >= star.maxLife) {
        scene.shootingStars.splice(i, 1);
      }
    }
  }

  if (festivalId === 'halloween') {
    for (const bat of scene.bats) {
      bat.wingPhase += bat.wingSpeed * dt;
      bat.x += (bat.vx + pointerWind.x * 0.25) * dt;
      bat.y += (bat.vy + Math.sin(nowSec * 1.9 + bat.wingPhase) * 14) * dt;
      if (bat.vx > 0 && bat.x > width + 32) {
        bat.x = -28;
        bat.y = randomRange(
          height * 0.06,
          isPlayerRoute ? height * 0.16 : height * 0.28,
        );
      } else if (bat.vx < 0 && bat.x < -32) {
        bat.x = width + 28;
        bat.y = randomRange(
          height * 0.06,
          isPlayerRoute ? height * 0.16 : height * 0.28,
        );
      }
    }
  }

  if (festivalId === 'mid-autumn') {
    for (const band of scene.mistBands) {
      band.x += band.vx * dt;
      band.y += Math.sin(nowSec * 0.5 + band.phase) * 3 * dt;
      if (band.x - band.width * 0.5 > width + 40) {
        band.x = -band.width * 0.6;
      }
    }
  }
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  radius: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.quadraticCurveTo(0, 0, 0, radius);
  ctx.quadraticCurveTo(0, 0, -radius, 0);
  ctx.quadraticCurveTo(0, 0, 0, -radius);
  ctx.closePath();
  ctx.fill();
}

function drawHeartPath(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, r * 0.35);
  ctx.bezierCurveTo(-r * 0.9, -r * 0.45, -r * 1.1, r * 0.55, 0, r * 1.1);
  ctx.bezierCurveTo(r * 1.1, r * 0.55, r * 0.9, -r * 0.45, 0, r * 0.35);
  ctx.closePath();
}

function fillSoftRadialOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  innerColor: string,
  outerColor: string,
): void {
  const grad = ctx.createRadialGradient?.(x, y, 0, x, y, radius);
  if (grad) {
    grad.addColorStop(0, innerColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = innerColor;
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function drawFestivalScene(
  ctx: CanvasRenderingContext2D,
  scene: FestivalCanvasScene,
  nowSec: number,
): void {
  ctx.clearRect(0, 0, scene.width, scene.height);
  const { festivalId, opacityScale } = scene;

  if (festivalId === 'mid-autumn') {
    for (const band of scene.mistBands) {
      ctx.save();
      ctx.globalAlpha = clampAlpha(band.alpha * opacityScale);
      const grad = ctx.createLinearGradient?.(
        band.x - band.width / 2,
        band.y,
        band.x + band.width / 2,
        band.y,
      );
      if (grad) {
        grad.addColorStop(0, 'rgba(254, 243, 199, 0)');
        grad.addColorStop(0.5, 'rgba(254, 243, 199, 0.85)');
        grad.addColorStop(1, 'rgba(254, 243, 199, 0)');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = 'rgba(254, 243, 199, 0.45)';
      }
      ctx.beginPath();
      ctx.ellipse(
        band.x,
        band.y,
        band.width * 0.5,
        band.height * 0.5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }
  }

  for (const p of scene.particles) {
    const pulse = 0.78 + 0.22 * Math.sin(nowSec * 2.4 + p.phase);
    const alpha = clampAlpha(p.alpha * pulse * opacityScale);
    ctx.save();
    ctx.globalAlpha = alpha;

    if (festivalId === 'christmas') {
      if (p.kind === 'accent') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.phase * 0.25);
        drawFourPointStar(
          ctx,
          p.size * 1.15,
          p.tone > 0.5 ? '#fef08a' : '#e0f2fe',
        );
      } else {
        const orbColor =
          p.tone > 0.66
            ? 'rgba(253, 224, 71, 0.55)'
            : p.tone > 0.33
              ? 'rgba(248, 113, 113, 0.45)'
              : 'rgba(52, 211, 153, 0.45)';
        fillSoftRadialOrb(
          ctx,
          p.x,
          p.y,
          p.size * 1.8,
          orbColor,
          'rgba(255, 255, 255, 0)',
        );
      }
    } else if (festivalId === 'spring-festival') {
      if (p.kind === 'accent') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.phase + nowSec * p.spin);
        ctx.scale(Math.cos(p.tumblePhase), 1);
        ctx.fillStyle = p.tone > 0.45 ? '#fbbf24' : '#ef4444';
        ctx.fillRect(
          -p.size * 0.7,
          -p.size * 0.42,
          p.size * 1.4,
          p.size * 0.84,
        );
      } else {
        const emberColor =
          p.tone > 0.35
            ? 'rgba(251, 191, 36, 0.85)'
            : 'rgba(248, 113, 113, 0.8)';
        fillSoftRadialOrb(
          ctx,
          p.x,
          p.y,
          p.size * 1.35,
          emberColor,
          'rgba(245, 158, 11, 0)',
        );
        ctx.strokeStyle = p.tone > 0.35 ? '#fde68a' : '#fca5a5';
        ctx.lineWidth = Math.max(0.8, p.size * 0.24);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.14, p.y + p.size * 2.2);
        ctx.stroke();
      }
    } else if (festivalId === 'lantern-festival') {
      const r = p.size * 2.6;
      fillSoftRadialOrb(
        ctx,
        p.x,
        p.y,
        r,
        'rgba(254, 240, 138, 0.72)',
        'rgba(249, 115, 22, 0)',
      );
      const w = p.size * 1.05;
      const h = p.size * 1.35;
      ctx.fillStyle = p.tone > 0.5 ? '#fb923c' : '#ea580c';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.55, p.y - h * 0.5);
      ctx.lineTo(p.x + w * 0.55, p.y - h * 0.5);
      ctx.lineTo(p.x + w * 0.36, p.y + h * 0.48);
      ctx.lineTo(p.x - w * 0.36, p.y + h * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(p.x, p.y + h * 0.22, w * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(124, 45, 18, 0.85)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.36, p.y + h * 0.48);
      ctx.lineTo(p.x + w * 0.36, p.y + h * 0.48);
      ctx.stroke();
    } else if (festivalId === 'mid-autumn') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase + nowSec * p.spin);
      if (p.tone < 0.7) {
        const petalR = p.size * 0.52;
        ctx.fillStyle = p.tone > 0.3 ? '#fbbf24' : '#fef08a';
        for (let k = 0; k < 4; k++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.ellipse(
            petalR * 0.75,
            0,
            petalR * 0.68,
            petalR * 0.36,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      } else {
        drawFourPointStar(ctx, p.size * 0.85, '#fef3c7');
      }
    } else if (festivalId === 'dragon-boat') {
      if (p.tone < 0.72) {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.phase + nowSec * p.spin);
        ctx.scale(Math.max(0.25, Math.abs(Math.cos(p.tumblePhase))), 1);
        ctx.fillStyle = p.tone > 0.35 ? '#10b981' : '#059669';
        ctx.beginPath();
        ctx.moveTo(-p.size * 1.4, 0);
        ctx.quadraticCurveTo(0, -p.size * 0.56, p.size * 1.4, 0);
        ctx.quadraticCurveTo(0, p.size * 0.56, -p.size * 1.4, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        fillSoftRadialOrb(
          ctx,
          p.x,
          p.y,
          p.size * 1.4,
          p.tone > 0.86
            ? 'rgba(250, 204, 21, 0.75)'
            : 'rgba(45, 212, 191, 0.75)',
          'rgba(20, 184, 166, 0)',
        );
      }
    } else if (festivalId === 'qixi') {
      if (p.kind === 'accent') {
        ctx.translate(p.x, p.y);
        drawFourPointStar(
          ctx,
          p.size * 1.25,
          p.tone > 0.5 ? '#f9a8d4' : '#c7d2fe',
        );
      } else {
        fillSoftRadialOrb(
          ctx,
          p.x,
          p.y,
          p.size * 1.25,
          p.tone > 0.5
            ? 'rgba(244, 114, 182, 0.75)'
            : 'rgba(165, 180, 252, 0.78)',
          'rgba(99, 102, 241, 0)',
        );
      }
    } else if (festivalId === 'halloween') {
      const haloColor =
        p.tone > 0.45 ? 'rgba(249, 115, 22, 0.7)' : 'rgba(168, 85, 247, 0.7)';
      fillSoftRadialOrb(
        ctx,
        p.x,
        p.y,
        p.size * 2.1,
        haloColor,
        'rgba(124, 58, 237, 0)',
      );
      ctx.fillStyle = p.tone > 0.45 ? '#fed7aa' : '#e9d5ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.34, 0, Math.PI * 2);
      ctx.fill();
    } else if (festivalId === 'valentines') {
      if (p.kind === 'accent') {
        ctx.translate(p.x, p.y);
        ctx.fillStyle =
          p.tone > 0.5
            ? 'rgba(251, 113, 133, 0.6)'
            : 'rgba(244, 114, 182, 0.55)';
        drawHeartPath(ctx, p.size * 0.9);
        ctx.fill();
      } else {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.phase + nowSec * p.spin);
        ctx.scale(Math.max(0.3, Math.cos(p.tumblePhase)), 1);
        ctx.fillStyle = p.tone > 0.4 ? '#fb7185' : '#e11d48';
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 0.85);
        ctx.bezierCurveTo(
          p.size * 0.9,
          -p.size * 0.65,
          p.size * 0.85,
          p.size * 0.7,
          0,
          p.size * 0.95,
        );
        ctx.bezierCurveTo(
          -p.size * 0.85,
          p.size * 0.65,
          -p.size * 0.85,
          -p.size * 0.65,
          0,
          -p.size * 0.85,
        );
        ctx.closePath();
        ctx.fill();
      }
    } else if (festivalId === 'new-year') {
      if (p.kind === 'accent') {
        ctx.translate(p.x, p.y);
        drawFourPointStar(
          ctx,
          p.size * 1.1,
          p.tone > 0.5 ? '#fde047' : '#7dd3fc',
        );
      } else {
        ctx.strokeStyle =
          p.tone > 0.35
            ? 'rgba(253, 224, 71, 0.72)'
            : 'rgba(125, 211, 252, 0.72)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  if (festivalId === 'new-year') {
    for (const rocket of scene.fireworks) {
      if (!rocket.exploded) {
        ctx.save();
        ctx.globalAlpha = clampAlpha(0.85 * opacityScale);
        fillSoftRadialOrb(
          ctx,
          rocket.x,
          rocket.y,
          4.2,
          rocket.color,
          'rgba(245, 158, 11, 0)',
        );
        ctx.restore();
      } else {
        for (const spark of rocket.sparks) {
          if (spark.life >= spark.maxLife) continue;
          const fade = 1 - spark.life / spark.maxLife;
          ctx.save();
          ctx.globalAlpha = clampAlpha(fade * 0.88 * opacityScale);
          ctx.strokeStyle = spark.color;
          ctx.lineWidth = spark.size;
          ctx.beginPath();
          ctx.moveTo(spark.x, spark.y);
          ctx.lineTo(spark.x - spark.vx * 0.055, spark.y - spark.vy * 0.055);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  if (festivalId === 'qixi') {
    for (const star of scene.shootingStars) {
      const progress = star.life / star.maxLife;
      const envelope = Math.sin(Math.min(1, Math.max(0, progress)) * Math.PI);
      const norm = Math.hypot(star.vx, star.vy) || 1;
      const tailX = star.x - (star.vx / norm) * star.length;
      const tailY = star.y - (star.vy / norm) * star.length;
      ctx.save();
      ctx.globalAlpha = clampAlpha(star.alpha * envelope * opacityScale);
      const grad = ctx.createLinearGradient?.(star.x, star.y, tailX, tailY);
      if (grad) {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, star.color);
        grad.addColorStop(1, 'rgba(99, 102, 241, 0)');
        ctx.strokeStyle = grad;
      } else {
        ctx.strokeStyle = star.color;
      }
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(star.x, star.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (festivalId === 'halloween') {
    for (const bat of scene.bats) {
      const flap = Math.sin(bat.wingPhase) * bat.size * 0.48;
      const dir = bat.vx >= 0 ? 1 : -1;
      ctx.save();
      ctx.globalAlpha = clampAlpha(bat.alpha * opacityScale);
      ctx.translate(bat.x, bat.y);
      ctx.scale(dir, 1);
      ctx.fillStyle = '#3b0764';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(
        -bat.size * 0.65,
        -bat.size * 0.5 + flap,
        -bat.size * 1.2,
        flap * 0.5,
      );
      ctx.quadraticCurveTo(-bat.size * 0.5, bat.size * 0.2, 0, bat.size * 0.3);
      ctx.quadraticCurveTo(
        bat.size * 0.5,
        bat.size * 0.2,
        bat.size * 1.2,
        flap * 0.5,
      );
      ctx.quadraticCurveTo(bat.size * 0.65, -bat.size * 0.5 + flap, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}
