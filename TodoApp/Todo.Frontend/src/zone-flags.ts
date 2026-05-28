/**
 * Zone.js patch exclusions — loaded before zone.js via polyfills array in angular.json.
 *
 * Prevents Angular change detection from being triggered by high-frequency events
 * that are handled entirely outside the Angular zone (Konva canvas interactions).
 * Angular UI events (click, keydown, input, change) are NOT in this list and
 * continue to trigger normal change detection.
 */

// Skip RAF patching — Konva's render loop runs in requestAnimationFrame and
// should never trigger Angular change detection.
(window as any).__Zone_disable_requestAnimationFrame = true;

// High-frequency pointer/scroll events handled by Konva outside Angular zone.
(window as any).__zone_symbol__UNPATCHED_EVENTS = [
  'mousemove',
  'mouseenter',
  'mouseleave',
  'mouseover',
  'mouseout',
  'wheel',
  'scroll',
  'touchstart',
  'touchmove',
  'touchend',
  'pointermove',
  'pointerover',
  'pointerout',
  'pointerenter',
  'pointerleave',
  'resize',
];
