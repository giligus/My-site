/** Continuous subpixel mesh animation, with a Canvas 2D fallback. */
const TERRAIN_VERTEX = `#version 300 es
in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_position.x * 0.5 + 0.5, 0.5 - a_position.y * 0.5);
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const TERRAIN_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_image;
uniform vec4 u_crop;
uniform vec2 u_texel;
uniform float u_phase;
uniform float u_rise;

void main() {
  // Smooth per-pixel displacement instead of separate vertical image strips.
  float rise = u_rise * sin(v_uv.x * 8.0 - u_phase);
  float y = (v_uv.y + rise) / (1.0 + rise);
  if (y < 0.0 || y > 1.0) {
    outColor = vec4(1.0);
    return;
  }
  vec2 uv = u_crop.xy + vec2(v_uv.x, y) * u_crop.zw;
  vec2 lo = u_crop.xy + 0.5 * u_texel;
  vec2 hi = max(lo, u_crop.xy + u_crop.zw - 0.5 * u_texel);
  uv = clamp(uv, lo, hi);
  vec3 center = texture(u_image, uv).rgb;
  vec3 neighbors = (
    texture(u_image, clamp(uv + vec2(u_texel.x, 0.0), lo, hi)).rgb +
    texture(u_image, clamp(uv - vec2(u_texel.x, 0.0), lo, hi)).rgb +
    texture(u_image, clamp(uv + vec2(0.0, u_texel.y), lo, hi)).rgb +
    texture(u_image, clamp(uv - vec2(0.0, u_texel.y), lo, hi)).rgb
  ) * 0.25;
  // Restrained edge recovery, preserving the original line colors.
  vec3 detail = clamp((center - neighbors) * 0.20, vec3(-0.045), vec3(0.045));
  outColor = vec4(clamp(center + detail, 0.0, 1.0), 1.0);
}`;

function makeTerrainWebGL(canvas, image) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl || image.naturalWidth > gl.getParameter(gl.MAX_TEXTURE_SIZE) || image.naturalHeight > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return null;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error("Terrain shader could not compile");
    }
    return shader;
  };
  const program = gl.createProgram();
  const vertex = compile(gl.VERTEX_SHADER, TERRAIN_VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, TERRAIN_FRAGMENT);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, "a_position");
  const vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  let texture = null;
  function uploadTexture() {
    if (texture) return true;
    texture = gl.createTexture();
    if (!texture) return false;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.getError() === gl.NO_ERROR) return true;
    gl.deleteTexture(texture);
    texture = null;
    return false;
  }
  if (!uploadTexture()) return null;

  const uniform = name => gl.getUniformLocation(program, name);
  const cropUniform = uniform("u_crop");
  const phaseUniform = uniform("u_phase");
  const riseUniform = uniform("u_rise");
  gl.uniform1i(uniform("u_image"), 0);
  gl.uniform2f(uniform("u_texel"), 1 / image.naturalWidth, 1 / image.naturalHeight);
  const limits = gl.getParameter(gl.MAX_VIEWPORT_DIMS);

  return {
    resize(crop) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform4f(cropUniform, crop.left / image.naturalWidth, crop.top / image.naturalHeight, crop.width / image.naturalWidth, crop.height / image.naturalHeight);
    },
    maxWidth: limits[0],
    maxHeight: limits[1],
    draw(phase, rise) {
      if (gl.isContextLost() || !uploadTexture()) return false;
      gl.uniform1f(phaseUniform, phase);
      gl.uniform1f(riseUniform, rise);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
    suspend() {
      if (texture) gl.deleteTexture(texture);
      texture = null;
    }
  };
}

function makeTerrain2D(canvas, image) {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return null;
  let crop, scale;
  return {
    maxWidth: 8192,
    maxHeight: 8192,
    resize(nextCrop, nextScale) {
      crop = nextCrop;
      scale = nextScale;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
    },
    draw(phase, normalizedRise) {
      const { width, height } = canvas;
      if (!crop || !width || !height) return false;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      if (normalizedRise === 0) {
        context.drawImage(image, crop.left, crop.top, crop.width, crop.height, 0, 0, width, height);
        return true;
      }
      // Keep the original wave behavior on devices that lack WebGL 2.
      const step = Math.max(1, Math.round(5 * scale));
      for (let x = 0; x < width; x += step) {
        const stripWidth = Math.min(step, width - x);
        const position = (x + stripWidth / 2) / width;
        const rise = height * normalizedRise * Math.sin(position * 8 - phase);
        context.drawImage(image, crop.left + x / width * crop.width, crop.top, stripWidth / width * crop.width, crop.height, x, -rise, stripWidth, height + rise);
      }
      return true;
    }
  };
}

const TERRAIN_MAX_PIXELS = 3_500_000;
const TERRAIN_IDLE_RELEASE_MS = 10_000;
const TERRAIN_FRAME_INTERVAL = 1000 / 30;
const TERRAIN_CONTEXT_OPTIONS = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" };

function terrainScale(width, height) {
  return Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(TERRAIN_MAX_PIXELS / (width * height)));
}

function animateTerrain(terrain) {
  const image = terrain.querySelector("img");
  const fallbackCanvas = terrain.querySelector("canvas");
  if (!image || !fallbackCanvas || !("IntersectionObserver" in window) || !("ResizeObserver" in window)) return;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cycle = 10_000;
  const originalSrc = image.getAttribute("src");
  const hdSrc = image.getAttribute("data-hd-src");
  const hdWidth = Number(image.getAttribute("data-hd-width")) || 5016;
  let canvas = fallbackCanvas;
  let candidate = null;
  let renderer = null;
  let visible = false;
  let frameId = null;
  let idleTimer = null;
  let cssWidth = 0;
  let cssHeight = 0;
  let lastPaint = -Infinity;
  let triedHD = false;
  let upgrading = false;
  let needsResize = true;

  function resize() {
    needsResize = true;
    if (!renderer || !visible || document.hidden) return;
    const { width, height } = terrain.getBoundingClientRect();
    if (!width || !height) return;
    const scale = Math.min(terrainScale(width, height), renderer.maxWidth / width, renderer.maxHeight / height);
    const nextWidth = Math.max(1, Math.round(width * scale));
    const nextHeight = Math.max(1, Math.round(height * scale));
    if (canvas.width !== nextWidth) canvas.width = nextWidth;
    if (canvas.height !== nextHeight) canvas.height = nextHeight;
    cssWidth = width;
    cssHeight = height;
    const sourceWidth = Math.min(image.naturalWidth, image.naturalHeight * width / height);
    const sourceHeight = Math.min(image.naturalHeight, image.naturalWidth * height / width);
    renderer.resize({ left: (image.naturalWidth - sourceWidth) / 2, top: image.naturalHeight - sourceHeight, width: sourceWidth, height: sourceHeight }, scale);
    needsResize = false;
    if (reducedMotion.matches) paint(0, true);
  }

  function paint(time, still) {
    if (!renderer || !cssWidth || !cssHeight) return;
    const phase = (time % cycle) / cycle * Math.PI * 2;
    const strength = still ? 0 : Math.max(4.5, Math.min(7, cssWidth / 150)) / cssHeight;
    if (renderer.draw(phase, strength)) {
      terrain.classList.add("has-canvas-motion");
      canvas.classList.add("is-active");
    } else canvas.classList.remove("is-active");
  }

  function draw(time) {
    frameId = null;
    if (!renderer || !visible || document.hidden || reducedMotion.matches) return;
    if (needsResize) resize();
    // The slow ten-second wave needs only 30 rendered frames per second.
    if (time - lastPaint >= TERRAIN_FRAME_INTERVAL - 0.75) {
      paint(time, false);
      lastPaint = time;
    }
    frameId = requestAnimationFrame(draw);
  }

  function stop() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
  }

  function syncAnimation() {
    stop();
    if (!visible || document.hidden) {
      canvas.classList.remove("is-active");
      if (renderer && idleTimer === null) {
        idleTimer = setTimeout(() => {
          idleTimer = null;
          if (visible && !document.hidden) return;
          // Retain the lightweight decoded image/cache, not the GPU mipmap
          // allocation or a full-size drawing buffer for an inactive section.
          renderer?.suspend?.();
          canvas.width = 1;
          canvas.height = 1;
          needsResize = true;
        }, TERRAIN_IDLE_RELEASE_MS);
      }
      return;
    }
    if (idleTimer !== null) { clearTimeout(idleTimer); idleTimer = null; }
    if (!renderer) { initialize(); return; }
    if (needsResize) resize();
    if (reducedMotion.matches) { paint(0, true); return; }
    lastPaint = -Infinity;
    frameId = requestAnimationFrame(draw);
  }

  function initialize() {
    if (renderer || upgrading || !visible || document.hidden || !image.complete || !image.naturalWidth) return;
    const { width, height } = terrain.getBoundingClientRect();
    if (!width || !height) return;
    // Set up the GPU path only when the section is actually on screen.
    if (!candidate) {
      candidate = document.createElement("canvas");
      candidate.className = fallbackCanvas.className;
      candidate.setAttribute("aria-hidden", "true");
    }
    // Object-cover can use a wider equivalent image than the viewport.
    const needed = Math.max(width, height * image.naturalWidth / image.naturalHeight) * terrainScale(width, height);
    if (!triedHD && hdSrc && hdWidth > image.naturalWidth && needed > image.naturalWidth * 0.97 && width >= 900) {
      triedHD = true;
      // Do not send a large image to a GPU that cannot upload the texture.
      let gl = null;
      try { gl = candidate.getContext("webgl2", TERRAIN_CONTEXT_OPTIONS); } catch (_) {}
      if (gl && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= hdWidth) {
        upgrading = true;
        image.src = hdSrc;
        return;
      }
    }
    // Use the original compatible 2D canvas if the separate WebGL canvas fails.
    try { renderer = makeTerrainWebGL(candidate, image); } catch (_) { renderer = null; }
    if (renderer) {
      canvas = candidate;
      fallbackCanvas.replaceWith(canvas);
      candidate.addEventListener("webglcontextlost", () => {
        stop();
        canvas.replaceWith(fallbackCanvas);
        canvas = fallbackCanvas;
        renderer = makeTerrain2D(canvas, image);
        needsResize = true;
        syncAnimation();
      }, { once: true });
    } else renderer = makeTerrain2D(canvas, image);
    if (!renderer) return;
    needsResize = true;
    syncAnimation();
  }

  image.addEventListener("load", () => { upgrading = false; if (visible) initialize(); });
  image.addEventListener("error", () => {
    if (!upgrading) return;
    upgrading = false;
    image.src = originalSrc;
  });
  new ResizeObserver(resize).observe(terrain);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncAnimation();
  }).observe(terrain);
  reducedMotion.addEventListener("change", syncAnimation);
  document.addEventListener("visibilitychange", syncAnimation);
  window.addEventListener("resize", resize, { passive: true });
}

document.querySelectorAll("[data-terrain]").forEach(animateTerrain);
