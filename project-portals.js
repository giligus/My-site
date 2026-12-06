let closeActiveProjectPreview = null;

document.querySelectorAll(".project-card").forEach((card) => {
  const button = card.querySelector(".project-card__preview");
  const link = card.querySelector(".project-card__actions a");
  const title = card.querySelector("h3").textContent;
  const panel = document.getElementById(button.getAttribute("aria-controls"));
  const viewport = panel.querySelector(".project-portal__viewport");
  const message = panel.querySelector(".project-portal__message");
  const site = card.hasAttribute("data-live-preview") ? new URL(link.href) : null;
  const fallback = link.hasAttribute("download")
    ? "Download the desktop app to try this project."
    : "Open the project to see the live site.";

  let hovered = false;
  let pinned = false;
  let hoverTimer;
  let loadTimer;
  let frame;

  function loadPreview() {
    if (!site || frame) return;

    viewport.classList.remove("has-live-preview");
    message.textContent = "Opening live preview…";
    frame = document.createElement("iframe");
    frame.title = `Live view of ${title}`;
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.referrerPolicy = "no-referrer";
    frame.sandbox.add("allow-scripts");
    if (site.origin !== window.location.origin) {
      frame.sandbox.add("allow-same-origin");
    }

    loadTimer = window.setTimeout(() => {
      message.textContent = "The live view is taking longer to open. Use Open project to visit it directly.";
    }, 8000);

    frame.addEventListener("load", (event) => {
      if (event.currentTarget !== frame) return;
      window.clearTimeout(loadTimer);
      viewport.classList.add("has-live-preview");
    }, { once: true });
    frame.src = site.href;
    viewport.append(frame);
  }

  function updatePreview() {
    const open = hovered || pinned;
    card.classList.toggle("is-preview-open", open);
    button.setAttribute("aria-expanded", String(open));
    panel.setAttribute("aria-hidden", String(!open));
    button.textContent = pinned ? "Close preview" : open ? "Keep open" : "Preview";

    if (open) {
      if (closeActiveProjectPreview !== closePreview) closeActiveProjectPreview?.();
      closeActiveProjectPreview = closePreview;
      loadPreview();
    } else {
      if (closeActiveProjectPreview === closePreview) closeActiveProjectPreview = null;
      window.clearTimeout(loadTimer);
      frame?.remove();
      frame = null;
      viewport.classList.remove("has-live-preview");
    }
  }

  function closePreview() {
    window.clearTimeout(hoverTimer);
    hovered = false;
    pinned = false;
    updatePreview();
  }

  message.textContent = fallback;
  button.hidden = false;

  card.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    hoverTimer = window.setTimeout(() => {
      hovered = true;
      updatePreview();
    }, 140);
  });

  card.addEventListener("pointerleave", () => {
    window.clearTimeout(hoverTimer);
    hovered = false;
    updatePreview();
  });

  button.addEventListener("click", () => {
    pinned = !pinned;
    if (!pinned) hovered = false;
    updatePreview();
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeActiveProjectPreview?.();
});
