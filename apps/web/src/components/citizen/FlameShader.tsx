import React, { useEffect, useRef, useState } from 'react';

export interface FlameShaderProps {
  /** Height of the fire canvas (CSS value, e.g. '320px' or '100%'). */
  height?: string;
  /** Optional className applied to the wrapper container. */
  className?: string;
  /** Optional manual override to pause animation from preview controls. */
  paused?: boolean;
  /** Optional manual override to preview the reduced-motion still flame. */
  forceStill?: boolean;
  /** Accessible label when used as a decorative or illustrative element. */
  ariaLabel?: string;
}

const VERTEX_SHADER = /* glsl */ `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform float u_mobile;

  // Deterministic 2D hash -> [0, 1]
  float hash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  // Smooth value noise
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // Fractional Brownian motion (desktop: 5 octaves, mobile: 3 octaves)
  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);

    for (int i = 0; i < 5; i++) {
      if (u_mobile > 0.5 && i >= 3) break;
      v += amp * vnoise(p);
      p = rot * p * 2.06 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  // Ridged FBM creates sharp, needle-like gas-flame peaks and clean splits
  float ridgedFbm(vec2 p) {
    float v = 0.0;
    float amp = 0.55;
    float norm = 0.0;
    mat2 rot = mat2(0.82, 0.57, -0.57, 0.82);

    for (int i = 0; i < 5; i++) {
      if (u_mobile > 0.5 && i >= 3) break;
      float r = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
      v += amp * (r * r);
      norm += amp;
      p = rot * p * 2.08 + vec2(3.1, 7.7);
      amp *= 0.48;
    }
    return v / max(norm, 0.001);
  }

  // Computes sharp, uneven gas-flame tongues for one layer.
  // Purely upward noise advection: no repeating wave shape, no side-to-side sliding.
  float flameLayer(
    vec2 uv,
    float aspect,
    float t,
    float speed,
    float scaleX,
    float heightBase,
    float seed,
    float edgeSoftness
  ) {
    // Aspect-corrected horizontal coordinate with mild non-linear warp so widths differ organically
    float ax = uv.x * aspect * scaleX;
    float y = uv.y;

    // Non-periodic width variation (zero horizontal drift — changes only in place over time)
    float widthWarp = fbm(vec2(ax * 0.45 + seed * 2.7, t * 0.14 + seed * 5.3)) - 0.5;
    float x = ax + widthWarp * 1.15;

    // Non-periodic height envelope modulated strictly in time (no sideways scrolling)
    float envMacro = fbm(vec2(x * 0.62 + seed * 6.1, t * 0.22 + seed * 1.9));
    float envMicro = ridgedFbm(vec2(x * 1.38 + seed * 3.4, t * 0.36 + seed * 8.2));
    // Tall dramatic spikes beside short quiet gaps
    float env = mix(0.20, 1.12, clamp(envMacro * 0.65 + envMicro * 0.62 - 0.10, 0.0, 1.0)) * heightBase;

    // Pure upward advection with curl distortion concentrated toward upper tips
    float lift = pow(clamp(y, 0.0, 1.0), 1.38);
    vec2 upFlow = vec2(x * 0.92 + seed * 4.7, y * 1.85 - t * speed);
    float curlX = (fbm(upFlow + vec2(0.0, seed * 3.3)) - 0.5) * (0.28 + 1.05 * lift);
    float stretchY = (fbm(upFlow * 1.12 + vec2(7.1, 2.4 + seed)) - 0.5) * (0.20 + 0.42 * lift);

    // Sharp vertical tongues that pinch, stretch, and split into forks as they rise
    vec2 tongueCoord = vec2(x * 1.55 + curlX * 1.35 + seed * 5.1, y * 1.05 - t * (speed * 1.18) + stretchY);
    float primary = ridgedFbm(tongueCoord);

    // Secondary finer vertical split noise creates forked tips & vanishing wisps
    vec2 splitCoord = vec2(x * 2.85 + curlX * 2.1 + seed * 9.3, y * 1.65 - t * (speed * 1.55));
    float splits = ridgedFbm(splitCoord);

    // Combine so broad bases taper sharply into thin pointed tips
    float taper = smoothstep(0.0, 1.0, clamp(y / max(env, 0.08), 0.0, 1.35));
    float sharpness = mix(primary, primary * 0.62 + splits * 0.68, taper);

    // Distance field: solid hot base at y=0, carved aggressively higher up so tips stretch and vanish
    float baseSolid = 1.0 - smoothstep(0.0, 0.075 * heightBase, y);
    float density = (env - y * 0.95) + (sharpness - 0.52) * (0.34 + 0.68 * lift);

    // Thin pinch near upper envelope carves needle-like gas flame points
    float edge = 0.07 + 0.14 * taper;
    float flame = smoothstep(edge, edge + edgeSoftness, density);
    flame = max(flame, baseSolid * 0.98);

    // Detached vanishing tip flecks right above the tallest tongues
    float tipNoise = ridgedFbm(vec2(x * 3.1 + curlX * 2.4 + seed, y * 1.4 - t * (speed * 1.85)));
    float vanishMask = smoothstep(0.76, 0.96, tipNoise)
      * smoothstep(0.18, 0.38, y)
      * (1.0 - smoothstep(env * 0.78, env * 1.24, y));

    return clamp(max(flame, vanishMask * 0.75), 0.0, 1.0);
  }

  // A few small rising, fading sparks with gentle upward organic sway
  float sparksLayer(vec2 uv, float aspect, float t) {
    float total = 0.0;
    float count = u_mobile > 0.5 ? 7.0 : 12.0;

    for (int i = 0; i < 12; i++) {
      if (float(i) >= count) break;
      float fi = float(i);
      float seedX = 0.06 + 0.88 * hash(vec2(fi, 1.37));
      float seedSpeed = 0.14 + 0.22 * hash(vec2(fi, 4.91));
      float seedPhase = hash(vec2(fi, 9.23));
      float size = mix(0.0038, 0.0072, hash(vec2(fi, 13.7)));

      // Continuous upward lifecycle [0 -> 1]
      float life = fract(t * seedSpeed + seedPhase);
      float sy = life * 0.96;
      // Organic localized sway (no sideways sliding across the frame)
      float sway = (vnoise(vec2(fi * 3.7, t * 0.9 + sy * 4.5)) - 0.5) * 0.055;
      float sx = (seedX + sway) * aspect;

      vec2 diff = vec2(uv.x * aspect - sx, uv.y - sy);
      // Slight vertical stretch for tiny rising gas-ember streak
      diff.y *= 0.58;
      float dist = length(diff);

      float fade = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.38, 0.94, life));
      float blink = 0.62 + 0.38 * sin(t * 9.0 + fi * 6.3);
      total += smoothstep(size, size * 0.18, dist) * fade * blink;
    }

    return clamp(total, 0.0, 1.0);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution.xy;
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    float t = u_time;

    // Requested palette
    vec3 colInk    = vec3(0.055, 0.071, 0.251); // #0E1240
    vec3 colCobalt = vec3(0.141, 0.220, 0.910); // #2438E8
    vec3 colBlue   = vec3(0.357, 0.549, 1.000); // #5B8CFF
    vec3 colCore   = vec3(0.914, 1.000, 0.690); // #E9FFB0

    // Three distinct pointed gas-flame layers rising at different upward speeds
    float backMask = flameLayer(uv, aspect, t, 0.78, 1.95, 0.86, 1.3, 0.048);
    float midMask  = flameLayer(uv, aspect, t, 1.18, 2.35, 0.64, 4.7, 0.042);
    float coreMask = flameLayer(uv, aspect, t, 1.62, 2.75, 0.38, 8.9, 0.036);

    // Subtle upward heat glow hugging the lower gas flames (never washing out #0E1240)
    float heat = exp(-uv.y * 4.8) * (0.24 + 0.24 * backMask);

    vec3 color = colInk;
    color += colCobalt * heat * 0.42;
    color = mix(color, colCobalt, backMask);
    // Bright crisp ridge inside cobalt layer
    color = mix(color, mix(colCobalt, colBlue, 0.38), smoothstep(0.76, 0.99, backMask) * 0.30);
    color = mix(color, colBlue, midMask);
    color = mix(color, colCore, coreMask);

    // Small rising sparks (light blue -> white-lime hot flecks)
    float sparks = sparksLayer(uv, aspect, t);
    vec3 sparkCol = mix(colBlue, colCore, smoothstep(0.22, 0.82, sparks + (1.0 - uv.y) * 0.35));
    color = mix(color, sparkCol, sparks * 0.95);

    // Composite seamlessly onto #0E1240 background
    float alpha = clamp(max(max(backMask, midMask), max(coreMask, sparks)) + heat * 0.32, 0.0, 1.0);
    gl_FragColor = vec4(color, alpha);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/** Graceful 2D canvas fallback when WebGL is unavailable. */
function drawFallbackFlames(ctx: CanvasRenderingContext2D, width: number, height: number, t: number, mobile: boolean): void {
  ctx.clearRect(0, 0, width, height);
  const layers = [
    { color: '#2438E8', maxH: 0.72, speed: 0.75, count: mobile ? 10 : 16, seed: 1.1 },
    { color: '#5B8CFF', maxH: 0.52, speed: 1.15, count: mobile ? 10 : 16, seed: 4.3 },
    { color: '#E9FFB0', maxH: 0.32, speed: 1.55, count: mobile ? 8 : 14, seed: 8.7 },
  ];

  for (const layer of layers) {
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    const step = width / layer.count;
    for (let i = 0; i < layer.count; i++) {
      const x0 = i * step;
      const xMid = x0 + step * 0.5;
      const sway = Math.sin(t * layer.speed * 1.9 + i * 1.7 + layer.seed) * step * 0.18;
      const tongueH =
        height *
        layer.maxH *
        (0.45 + 0.55 * Math.abs(Math.sin(t * layer.speed + i * 2.13 + layer.seed)));
      const valleyY = height - height * layer.maxH * 0.22;
      ctx.quadraticCurveTo(x0 + step * 0.25, valleyY, xMid + sway, height - tongueH);
      ctx.quadraticCurveTo(x0 + step * 0.78, valleyY, x0 + step, valleyY);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  }
}

export function FlameShader({
  height = '320px',
  className = '',
  paused = false,
  forceStill = false,
  ariaLabel = 'Animated blue and lime flame effect',
}: FlameShaderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [systemReduced, setSystemReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setSystemReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const isStill = systemReduced || forceStill;
  const pausedRef = useRef(paused);
  const isStillRef = useRef(isStill);
  const controlRef = useRef<{ sync: () => void } | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
    isStillRef.current = isStill;
    controlRef.current?.sync();
  }, [paused, isStill]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let isVisible = true;
    let rafId: number | null = null;
    let elapsed = 12.4; // settled visually rich initial flame frame
    let lastTimestamp = performance.now();
    let isMobile = window.innerWidth <= 768;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });

    // Resize canvas with capped DPR (lower detail on mobile)
    const resize = () => {
      const rect = container.getBoundingClientRect();
      isMobile = window.innerWidth <= 768;
      const dpr = isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (gl) {
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
    };

    let renderFrame: (timeSec: number) => void;
    let cleanupGl: (() => void) | undefined;

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      const program = vs && fs ? gl.createProgram() : null;

      if (vs && fs && program) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);

        if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.useProgram(program);

          const buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
            gl.STATIC_DRAW
          );

          const posLoc = gl.getAttribLocation(program, 'a_position');
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

          const resLoc = gl.getUniformLocation(program, 'u_resolution');
          const timeLoc = gl.getUniformLocation(program, 'u_time');
          const mobileLoc = gl.getUniformLocation(program, 'u_mobile');

          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

          renderFrame = (timeSec: number) => {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform2f(resLoc, canvas.width, canvas.height);
            gl.uniform1f(timeLoc, timeSec);
            gl.uniform1f(mobileLoc, isMobile ? 1.0 : 0.0);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          };

          cleanupGl = () => {
            gl.deleteBuffer(buffer);
            gl.deleteProgram(program);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
          };
        } else {
          const ctx = canvas.getContext('2d');
          renderFrame = (timeSec: number) => {
            if (ctx) drawFallbackFlames(ctx, canvas.width, canvas.height, timeSec, isMobile);
          };
        }
      } else {
        const ctx = canvas.getContext('2d');
        renderFrame = (timeSec: number) => {
          if (ctx) drawFallbackFlames(ctx, canvas.width, canvas.height, timeSec, isMobile);
        };
      }
    } else {
      const ctx = canvas.getContext('2d');
      renderFrame = (timeSec: number) => {
        if (ctx) drawFallbackFlames(ctx, canvas.width, canvas.height, timeSec, isMobile);
      };
    }

    resize();
    renderFrame(elapsed);

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      if (!isVisible || pausedRef.current || isStillRef.current) {
        rafId = null;
        return;
      }
      const delta = Math.min(0.05, Math.max(0, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      elapsed += delta;
      renderFrame(elapsed);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null || !isVisible || pausedRef.current || isStillRef.current) return;
      lastTimestamp = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    controlRef.current = {
      sync: () => {
        if (!isVisible || pausedRef.current || isStillRef.current) {
          stopLoop();
          if (isStillRef.current) {
            renderFrame(elapsed);
          }
        } else {
          startLoop();
        }
      },
    };

    const resizeObserver = new ResizeObserver(() => {
      resize();
      renderFrame(elapsed);
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((e) => e.isIntersecting);
        if (isVisible) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    if (!pausedRef.current && !isStillRef.current) {
      startLoop();
    }

    return () => {
      controlRef.current = null;
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      cleanupGl?.();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', width: '100%', height, overflow: 'hidden' }}
      role="img"
      aria-label={ariaLabel}
    >
      <canvas
        ref={canvasRef}
        style={{ display: 'block', width: '100%', height: '100%' }}
      />
    </div>
  );
}
