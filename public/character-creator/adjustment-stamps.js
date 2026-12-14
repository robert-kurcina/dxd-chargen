// Centers and available widths in the existing 576 x 756 sheet viewBox.
// The performance margin fits two stamps across. Additional rows share
// the same score's vertical space, independent of browser zoom.
const slots = new Map([
  ["Bodypoints", [14, 624, 26]],
  ["Recovery Rate", [14, 649, 26]],
  ["Endurance", [14, 674, 26]],
  ["Resilience", [14, 699, 26]],
  ["Resistance", [14, 725, 26]],
  ["Favor Dice", [238, 674, 15]],
  ["Manapool", [238, 725, 15]],
  ["ZED", [529, 240, 54]],
  ["Movement", [60, 638, 96, "back"]],
  ["Carrying", [164, 638, 96, "back"]],
  ["Throwing", [273, 638, 96, "back"]],
  ["Jumping", [376, 638, 96, "back"]],
]);

export function stampLayout(entries) {
  const placements = [];
  for (const [target, [x, y, width, page = "front"]] of slots) {
    const group = entries.filter(entry => entry.target === target);
    if (!group.length) continue;
    const rows = width === 26 && group.length > 2 ? 2 : 1;
    const columns = Math.ceil(group.length / rows);
    const size = Math.min(rows === 2 ? 11 : page === "back" ? 14 : 16, width / columns - 1);
    group.forEach((entry, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const caption = entry.condition ? { Movement: "Sprint only", Jumping: "Assisted", ZED: "Test DM" }[target]
        : entry.source === "Brawn (Basic Shoulder)" ? "Shoulder" : "";
      const step = Math.min(width / columns, page === "back" || target === "ZED" ? 34 : size + 1);
      const count = Math.min(columns, group.length - row * columns);
      placements.push({ entry, page, caption, size,
        x: x + (column - (count - 1) / 2) * step,
        y: y + (row - (rows - 1) / 2) * (size + 1) - (caption ? 3 : 0) });
    });
  }
  return placements;
}

export function syncAdjustmentStamps(entries) {
  const layers = {};
  for (const id of ["front", "back"]) {
    const page = document.getElementById(id);
    const layer = page.querySelector(".adjustment-stamps") ?? document.createElement("div");
    layer.className = "adjustment-stamps";
    layer.replaceChildren();
    if (!layer.parentNode) page.append(layer);
    layers[id] = layer;
  }
  for (const { entry, page, x, y, size, caption } of stampLayout(entries)) {
    const stamp = document.createElement("span");
    stamp.className = "adjustment-stamp";
    stamp.dataset.target = entry.target;
    stamp.title = entry.label;
    stamp.setAttribute("role", "img");
    stamp.setAttribute("aria-label", entry.label);
    stamp.style.left = `${100 * x / 576}%`;
    stamp.style.top = `${100 * y / 756}%`;
    stamp.style.width = `${100 * size / 576}%`;
    // Keep the exact signed amount even for fractions, missing PNGs or
    // magnitudes outside the existing artwork range.
    const fallback = document.createElement("span");
    fallback.textContent = (entry.family === "allometric" ? "A" : "") + entry.signed;
    fallback.style.fontSize = `${size * Math.min(.59, 1.65 / fallback.textContent.length) / 5.76}cqw`;
    stamp.append(fallback);
    if (entry.filename) {
      const image = new Image();
      image.alt = "";
      image.hidden = true;
      image.onload = () => { fallback.hidden = true; image.hidden = false; };
      image.src = "/api/data-assets/decals/" + encodeURIComponent(entry.filename);
      stamp.append(image);
    }
    if (caption) {
      const note = document.createElement("small");
      note.textContent = caption;
      stamp.append(note);
    }
    layers[page].append(stamp);
  }
}

export async function drawAdjustmentStamps(context, page, pageRect, scaleX, scaleY) {
  for (const stamp of page.querySelectorAll(".adjustment-stamp")) {
    const image = stamp.querySelector("img");
    const ready = image && await image.decode().then(() => true, () => false);
    const rect = stamp.getBoundingClientRect();
    const left = (rect.left - pageRect.left) * scaleX;
    const top = (rect.top - pageRect.top) * scaleY;
    const width = rect.width * scaleX;
    const height = rect.height * scaleY;
    if (ready) context.drawImage(image, left, top, width, height);
    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#111";
    for (const text of stamp.querySelectorAll(ready ? "small" : "span, small")) {
      context.font = `bold ${parseFloat(getComputedStyle(text).fontSize) * scaleX}px Arial`;
      const center = text.tagName === "SMALL" ? top + height + text.getBoundingClientRect().height * scaleY / 2 : top + height / 2;
      context.fillText(text.textContent, left + width / 2, center);
    }
    context.restore();
  }
}
