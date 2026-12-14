// Score slots use the left edge and vertical center of the white box in
// the 576 x 756 front SVG. Heading slots use the center of the free space.
const scoreSize = 21;
const overlap = 0.2;
const slots = new Map([
  ["Bodypoints", [33.54, 623.17]],
  ["Recovery Rate", [33.54, 648.42]],
  ["Endurance", [33.54, 673.66]],
  ["Resilience", [33.54, 699.06]],
  ["Resistance", [33.54, 724.45]],
  ["Favor Dice", [248.37, 673.66]],
  ["Manapool", [248.37, 724.45]],
  ["ZED", [529, 240, 54]],
  ["Movement", [60, 638, 96, "back"]],
  ["Carrying", [164, 638, 96, "back"]],
  ["Throwing", [273, 638, 96, "back"]],
  ["Jumping", [376, 638, 96, "back"]],
]);

// Rows are the lower decal, columns the upper. Distances use the opaque
// edges at a 36% rise for Trait +/? and Skill +/? artwork respectively.
const contact = [
  [.73, .93, .90, .62],
  [.56, .79, .69, .44],
  [.90, .84, .76, .70],
  [.93, .84, .81, .79],
];
const shape = entry => (entry.family === "skill" ? 2 : 0) + Number(entry.amount < 0);

export function stampLayout(entries) {
  const placements = [];
  for (const [target, [x, y, width, page = "front"]] of slots) {
    const group = entries.filter(entry => entry.target === target);
    if (!group.length) continue;
    const score = width === undefined;
    // At a 36% rise, the opaque edges meet at these fractions of PNG width.
    // The triangular minus has a wider base than its tip.
    const scale = score ? 1.065 : 1;
    const columns = score ? [...group].reverse() : group;
    const offsets = [0];
    for (let i = 1; i < group.length; i++) {
      const [lower, upper] = i % 2 ? [columns[i - 1], columns[i]] : [columns[i], columns[i - 1]];
      const gap = contact[shape(lower)][shape(upper)];
      offsets.push(offsets[i - 1] + gap * scale);
    }
    const span = offsets.at(-1);
    const heading = page === "back";
    const start = { Movement: 102, Carrying: 205, Throwing: 311, Jumping: 414 }[target];
    const size = score
      ? Math.min(span ? 17.8 : scoreSize, (x - 1) / (span + 1 - overlap))
      : heading ? Math.min(scoreSize, 38 / (1 + span)) : Math.min(page === "back" ? 14 : 16, width / (1 + span));
    group.forEach((entry, index) => {
      const caption = entry.condition === "Basic Shoulder only" ? "Shoulder" : entry.condition ? { Movement: "Sprint only", Jumping: "Assisted", ZED: "Test DM", Carrying: "Max" }[target]
        : entry.source === "Brawn (Basic Shoulder)" ? "Shoulder" : "";
      const column = score ? group.length - index - 1 : index;
      const rise = span ? (column % 2 ? -1 : 1) * .18 * scale * size : 0;
      const center = heading ? (span ? 646 : caption ? 645 : 651) : y - (caption ? 3 : 0);
      placements.push({ entry, page, caption, size,
        x: score ? x - (0.5 - overlap + span - offsets[column]) * size
          : (heading ? start : x - span * size / 2) + offsets[column] * size,
        y: center + rise });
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
      if (caption === "Shoulder" && size < 16) {
        note.style.top = "auto";
        note.style.bottom = "100%";
      }
      stamp.append(note);
    }
    layers[page].append(stamp);
  }
}

export async function drawAdjustmentStamps(context, page, pageRect, scaleX, scaleY) {
  for (const stamp of page.querySelectorAll(".adjustment-stamp")) {
    const image = stamp.querySelector("img");
    const ready = image && await image.decode().then(() => true, () => false);
    const rect = (ready ? image : stamp).getBoundingClientRect();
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
      const bounds = text.getBoundingClientRect();
      const center = (bounds.top - pageRect.top + bounds.height / 2) * scaleY;
      context.fillText(text.textContent, left + width / 2, center);
    }
    context.restore();
  }
}
