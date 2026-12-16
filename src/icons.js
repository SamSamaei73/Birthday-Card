const shapes = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  heart:
    '<path d="M12 20S3 14.5 3 8.5a5 5 0 0 1 9-2.5 5 5 0 0 1 9 2.5c0 6-9 11.5-9 11.5Z"/>',
  people:
    '<circle cx="10" cy="8" r="3"/><path d="M4 19v-2a6 6 0 0 1 12 0v2m0-14a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 5"/>',
  lock: '<rect x="5.5" y="10" width="13" height="11" rx="2.5"/><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3"/>',
  cake: '<path d="M3 20h18M5 19v-7h14v7M5 15q2 3 4 0 3 3 6 0 2 3 4 0M9 12V8m6 4V8m-6-3 1-2m5 2 1-2"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V4H4v13h4"/>',
};
export const icon = (key) =>
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  shapes[key] +
  "</svg>";
