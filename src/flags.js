// Inline SVG flags: emoji flags render as plain letters on Windows.
const box = (body, extra = "") =>
  '<svg viewBox="0 0 60 40" aria-hidden="true" focusable="false"' +
  extra +
  ">" +
  body +
  "</svg>";

const spokes = Array.from({ length: 24 }, (_, i) => {
  const a = (i * Math.PI) / 12;
  return (
    "M30 20L" +
    (30 + 5.4 * Math.cos(a)).toFixed(2) +
    " " +
    (20 + 5.4 * Math.sin(a)).toFixed(2)
  );
}).join("");

export const flags = {
  en: box(
    '<clipPath id="uk-t"><path d="M30 20h30v20zv20H0zH0V0zV0h30z"/></clipPath>' +
      '<rect width="60" height="40" fill="#012169"/>' +
      '<path d="M0 0l60 40M60 0L0 40" stroke="#fff" stroke-width="8"/>' +
      '<path d="M0 0l60 40M60 0L0 40" clip-path="url(#uk-t)" stroke="#C8102E" stroke-width="5"/>' +
      '<path d="M30 0v40M0 20h60" stroke="#fff" stroke-width="12"/>' +
      '<path d="M30 0v40M0 20h60" stroke="#C8102E" stroke-width="7"/>',
  ),
  it: box(
    '<rect width="20" height="40" fill="#009246"/><rect x="20" width="20" height="40" fill="#fff"/><rect x="40" width="20" height="40" fill="#CE2B37"/>',
  ),
  lt: box(
    '<rect width="60" height="13.4" fill="#FDB913"/><rect y="13.3" width="60" height="13.4" fill="#006A44"/><rect y="26.6" width="60" height="13.4" fill="#C1272D"/>',
  ),
  uk: box(
    '<rect width="60" height="20" fill="#0057B7"/><rect y="20" width="60" height="20" fill="#FFD700"/>',
  ),
  hi: box(
    '<rect width="60" height="13.4" fill="#FF9933"/><rect y="13.3" width="60" height="13.4" fill="#fff"/><rect y="26.6" width="60" height="13.4" fill="#138808"/>' +
      '<g fill="none" stroke="#000080" stroke-width=".55"><circle cx="30" cy="20" r="5.6" stroke-width=".8"/><path d="' +
      spokes +
      '"/></g><circle cx="30" cy="20" r="1.1" fill="#000080"/>',
  ),
};
