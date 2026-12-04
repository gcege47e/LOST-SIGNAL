import { Color3 } from '@babylonjs/core/Maths/math.color';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';
import { PALETTE, type Theme } from '@lost-signal/shared';

const FONT = 'Inter, Segoe UI, system-ui, sans-serif';
const MONO = 'ui-monospace, Menlo, Consolas, monospace';

type Draw = (ctx: CanvasRenderingContext2D, size: number) => void;

export class MaterialLibrary {
  private cache = new Map<string, StandardMaterial>();
  private textureCache = new Map<string, Texture>();
  private textures: DynamicTexture[] = [];

  constructor(private readonly scene: Scene) {}

  private canvasTexture(key: string, size: number, draw: Draw, uScale = 1, vScale = 1): Texture {
    const cacheKey = `tex:${key}`;
    const existing = this.textureCache.get(cacheKey);
    if (existing) return existing;
    const texture = new DynamicTexture(`tex_${key}`, { width: size, height: size }, this.scene, false);
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    draw(ctx, size);
    texture.update(false);
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
    texture.uScale = uScale;
    texture.vScale = vScale;
    texture.anisotropicFilteringLevel = 4;
    this.textures.push(texture);
    this.textureCache.set(cacheKey, texture);
    return texture;
  }

  solid(key: string, color: string, options: {
    emissive?: string;
    emissiveIntensity?: number;
    specular?: number;
    alpha?: number;
    backFaceCulling?: boolean;
  } = {}): StandardMaterial {
    const cacheKey = `mat:${key}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    const mat = new StandardMaterial(cacheKey, this.scene);
    mat.diffuseColor = Color3.FromHexString(color);
    mat.specularColor = new Color3(options.specular ?? 0.08, options.specular ?? 0.08, options.specular ?? 0.08);
    mat.specularPower = 32;
    if (options.emissive) {
      mat.emissiveColor = Color3.FromHexString(options.emissive).scale(options.emissiveIntensity ?? 1);
    }
    if (options.alpha !== undefined) {
      mat.alpha = options.alpha;
      mat.backFaceCulling = options.backFaceCulling ?? false;
    }
    mat.maxSimultaneousLights = 8;
    this.cache.set(cacheKey, mat);
    return mat;
  }

  emissive(key: string, color: string, intensity = 1): StandardMaterial {
    const mat = this.solid(key, '#000000', { emissive: color, emissiveIntensity: intensity });
    mat.diffuseColor = new Color3(0, 0, 0);
    mat.specularColor = Color3.Black();
    return mat;
  }

  glass(key: string, tint: string, alpha = 0.22): StandardMaterial {
    const mat = this.solid(key, tint, { alpha, backFaceCulling: false, specular: 0.4, emissive: tint, emissiveIntensity: 0.12 });
    mat.alpha = alpha;
    mat.needDepthPrePass = true;
    return mat;
  }

  floor(theme: Theme, id: string): StandardMaterial {
    const key = `floor:${id}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const base = theme.floor;
    const accent = theme.wallTrim;
    const texture = this.canvasTexture(
      `floor_${id}`,
      256,
      (ctx, size) => {
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);
        const tile = size / 4;
        for (let y = 0; y < 4; y++) {
          for (let x = 0; x < 4; x++) {
            const shade = 8 + Math.random() * 14;
            ctx.fillStyle = `rgba(255,255,255,${(shade / 255).toFixed(3)})`;
            ctx.fillRect(x * tile + 2, y * tile + 2, tile - 4, tile - 4);
            if (Math.random() > 0.75) {
              ctx.fillStyle = 'rgba(0,0,0,0.18)';
              ctx.fillRect(x * tile + 6, y * tile + 6, tile - 12, tile - 12);
            }
          }
        }
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.85;
        for (let i = 0; i <= 4; i++) {
          ctx.beginPath();
          ctx.moveTo(i * tile, 0);
          ctx.lineTo(i * tile, size);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i * tile);
          ctx.lineTo(size, i * tile);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let i = 0; i < 26; i++) {
          ctx.fillRect(Math.random() * size, Math.random() * size, Math.random() * 22 + 4, 1.5);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 5;
        ctx.strokeRect(6, 6, size - 12, size - 12);
      },
      5,
      5,
    );
    const mat = new StandardMaterial(key, this.scene);
    mat.diffuseTexture = texture;
    mat.specularColor = new Color3(0.16, 0.2, 0.22);
    mat.specularPower = 64;
    mat.maxSimultaneousLights = 8;
    this.cache.set(key, mat);
    return mat;
  }

  wall(theme: Theme, id: string): StandardMaterial {
    const key = `wall:${id}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const base = theme.wall;
    const trim = theme.wallTrim;
    const texture = this.canvasTexture(
      `wall_${id}`,
      256,
      (ctx, size) => {
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);
        // Panel seams
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, size * 0.52, size, 3);
        ctx.fillRect(0, size * 0.79, size, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(0, size * 0.52 + 4, size, 1);
        // Vertical joins
        for (const x of [0, size * 0.5]) {
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.fillRect(x, 0, 2, size);
        }
        // Hazard band
        ctx.fillStyle = trim;
        ctx.fillRect(0, size * 0.63, size, size * 0.035);
        // Scuffs and grime
        for (let i = 0; i < 42; i++) {
          const alpha = 0.03 + Math.random() * 0.08;
          ctx.fillStyle = `rgba(0,0,0,${alpha.toFixed(3)})`;
          const w = Math.random() * 60 + 6;
          ctx.fillRect(Math.random() * size, Math.random() * size, w, Math.random() * 4 + 1);
        }
        // Rivets
        ctx.fillStyle = 'rgba(210,235,240,0.18)';
        for (let x = 18; x < size; x += 44) {
          ctx.beginPath();
          ctx.arc(x, 12, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x, size - 14, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      2,
      1,
    );
    const mat = new StandardMaterial(key, this.scene);
    mat.diffuseTexture = texture;
    mat.specularColor = new Color3(0.04, 0.05, 0.06);
    mat.maxSimultaneousLights = 8;
    this.cache.set(key, mat);
    return mat;
  }

  hazard(stripe = PALETTE.yellow): StandardMaterial {
    const key = `hazard:${stripe}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const texture = this.canvasTexture(
      `hazard_${stripe}`,
      128,
      (ctx, size) => {
        ctx.fillStyle = '#15181c';
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = stripe;
        ctx.save();
        ctx.translate(size / 2, size / 2);
        ctx.rotate(-Math.PI / 4);
        for (let i = -size; i < size; i += 34) {
          ctx.fillRect(i, -size, 17, size * 2);
        }
        ctx.restore();
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let i = 0; i < 16; i++) {
          ctx.fillRect(Math.random() * size, Math.random() * size, Math.random() * 14 + 2, 1);
        }
      },
      2,
      1,
    );
    const mat = new StandardMaterial(key, this.scene);
    mat.diffuseTexture = texture;
    mat.specularColor = new Color3(0.05, 0.05, 0.05);
    mat.maxSimultaneousLights = 8;
    this.cache.set(key, mat);
    return mat;
  }

  /** Emissive labelled panel used for signage and screens. */
  label(
    key: string,
    text: string,
    options: {
      color?: string;
      background?: string;
      border?: string;
      transparent?: boolean;
      width?: number;
      height?: number;
      mono?: boolean;
      align?: 'left' | 'center';
      sub?: string;
      fontSize?: number;
    } = {},
  ): StandardMaterial {
    const cacheKey = `label:${key}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    const w = options.width ?? 512;
    const h = options.height ?? 160;
    const texture = new DynamicTexture(`label_${key}`, { width: w, height: h }, this.scene, true);
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    if (!options.transparent) {
      ctx.fillStyle = options.background ?? '#0c1825';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = options.background ?? '#0c1825';
    } else {
      ctx.clearRect(0, 0, w, h);
    }
    if (options.border) {
      ctx.strokeStyle = options.border;
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, w - 12, h - 12);
    }
    ctx.fillStyle = options.color ?? '#83e6d6';
    ctx.font = `700 ${options.fontSize ?? 62}px ${options.mono ? MONO : FONT}`;
    ctx.textAlign = options.align ?? 'center';
    ctx.textBaseline = 'middle';
    const x = options.align === 'left' ? 34 : w / 2;
    ctx.fillText(text, x, options.sub ? h * 0.4 : h * 0.52);
    if (options.sub) {
      ctx.font = `500 24px ${FONT}`;
      ctx.fillStyle = 'rgba(200,240,245,0.6)';
      ctx.fillText(options.sub, x, h * 0.75);
    }
    // scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    texture.update();
    texture.anisotropicFilteringLevel = 4;
    this.textures.push(texture);
    const mat = new StandardMaterial(cacheKey, this.scene);
    mat.diffuseTexture = texture;
    mat.emissiveTexture = texture;
    mat.emissiveColor = new Color3(0.85, 0.95, 1);
    mat.diffuseColor = new Color3(0.25, 0.3, 0.32);
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.maxSimultaneousLights = 2;
    this.cache.set(cacheKey, mat);
    return mat;
  }

  dispose(): void {
    for (const texture of this.textures) texture.dispose();
    for (const material of this.cache.values()) material.dispose();
    this.textures = [];
    this.cache.clear();
    this.textureCache.clear();
  }
}
