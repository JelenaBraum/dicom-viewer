// Offsets are fractions of the displayed image, so the same point stays
// centered when changing zoom, resizing the viewport or advancing a slice.
export function setupViewport(canvas, zoom, fitButton) {
  const box = canvas.parentElement;
  let x = 0, y = 0, drag = null;

  function position() {
    canvas.style.transform = `translate(${(x - 0.5) * 100}%, ${(y - 0.5) * 100}%)`;
  }

  function layout() {
    if (!canvas.width || !canvas.height || !box.clientWidth || !box.clientHeight) return;
    const fit = Math.min(box.clientWidth / canvas.width, box.clientHeight / canvas.height);
    const scale = fit * Number(zoom.value) / 100;
    canvas.style.width = `${canvas.width * scale}px`;
    canvas.style.height = `${canvas.height * scale}px`;
    position();
  }

  function endDrag() {
    drag = null;
    box.classList.remove('dragging');
  }

  function reset() {
    endDrag();
    x = y = 0;
    zoom.value = 100;
    layout();
  }

  box.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || canvas.hidden || !canvas.width) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    box.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, left: event.clientX, top: event.clientY, x, y, width, height };
    box.classList.add('dragging');
  });
  box.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    // Allow even the outermost pixel to reach the center without losing the image.
    x = Math.max(-0.5, Math.min(0.5, drag.x + (event.clientX - drag.left) / drag.width));
    y = Math.max(-0.5, Math.min(0.5, drag.y + (event.clientY - drag.top) / drag.height));
    position();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    box.addEventListener(type, event => {
      if (drag?.id === event.pointerId) endDrag();
    });
  }
  zoom.oninput = layout;
  fitButton.onclick = reset;
  new ResizeObserver(layout).observe(box);
  return { reset, layout };
}
