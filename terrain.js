function animateTerrain(terrain) {
  const image = terrain.querySelector("img");
  const canvas = terrain.querySelector("canvas");
  const context = canvas.getContext("2d", { alpha: false });

  if (!context || !("IntersectionObserver" in window) || !("ResizeObserver" in window)) {
    return;
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cycle = 10_000;
  let visible = false;
  let frameId = null;
  let scale = 1;
  let sourceLeft = 0;
  let sourceTop = 0;
  let sourceWidth = 0;
  let sourceHeight = 0;

  function resize() {
    const { width, height } = terrain.getBoundingClientRect();
    if (!width || !height) {
      return;
    }

    // Render at up to 3× on dense displays, without scaling the source past its detail.
    const sourceScale = Math.max(1, image.naturalWidth / width);
    scale = Math.min(window.devicePixelRatio || 1, 3, sourceScale);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.imageSmoothingQuality = "high";

    // Use the same centered crop as the still image.
    sourceWidth = Math.min(image.naturalWidth, image.naturalHeight * width / height);
    sourceLeft = (image.naturalWidth - sourceWidth) / 2;
    sourceHeight = Math.min(image.naturalHeight, image.naturalWidth * height / width);
    sourceTop = image.naturalHeight - sourceHeight;
  }

  function draw(time) {
    const { width, height } = canvas;
    const phase = (time % cycle) / cycle * Math.PI * 2;
    const strength = Math.max(4.5, Math.min(7, width / scale / 150)) * scale;
    const step = Math.round(5 * scale);

    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    for (let x = 0; x < width; x += step) {
      const stripWidth = Math.min(step, width - x);
      const position = (x + stripWidth / 2) / width;
      const rise = strength * Math.sin(position * 8 - phase);

      // Stretch from the lower edge, keeping the foreground pinned.
      context.drawImage(
        image,
        sourceLeft + x / width * sourceWidth,
        sourceTop,
        stripWidth / width * sourceWidth,
        sourceHeight,
        x,
        -rise,
        stripWidth,
        height + rise,
      );
    }

    terrain.classList.add("has-canvas-motion");
    canvas.classList.add("is-active");
    frameId = requestAnimationFrame(draw);
  }

  function syncAnimation() {
    if (!visible || document.hidden || reducedMotion.matches) {
      cancelAnimationFrame(frameId);
      frameId = null;
      canvas.classList.remove("is-active");
    } else if (frameId === null) {
      frameId = requestAnimationFrame(draw);
    }
  }

  function start() {
    if (!image.naturalWidth) {
      return;
    }

    resize();
    new ResizeObserver(resize).observe(terrain);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncAnimation();
    }).observe(terrain);
    reducedMotion.addEventListener("change", syncAnimation);
    document.addEventListener("visibilitychange", syncAnimation);
  }

  if (image.complete) {
    start();
  } else {
    image.addEventListener("load", start, { once: true });
  }
}

document.querySelectorAll("[data-terrain]").forEach(animateTerrain);
