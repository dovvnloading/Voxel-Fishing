// The current panels use buttons and native details/summary controls. Keep
// discovery live: lazy content, disabled upgrades and forecasts can change.
const selector = 'button, summary, a[href], input, select, textarea, [tabindex]';

export function isFocusAvailable(element) {
  if (!element?.isConnected || element.matches(':disabled') ||
      element.closest('[inert]') || !element.getClientRects().length ||
      getComputedStyle(element).visibility !== 'visible') return false;
  // Descendants of a closed disclosure are not in the sequential focus order.
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent.matches('details:not([open])') &&
        !parent.querySelector(':scope > summary')?.contains(element)) return false;
  }
  return true;
}

export function tabStops(container) {
  return [...container.querySelectorAll(selector)].filter(element =>
    (element.tabIndex >= 0 ||
      element.matches('summary:not([tabindex])') && element.parentElement?.querySelector(':scope > summary') === element) &&
    isFocusAvailable(element));
}

export function focusIfAvailable(element, preventScroll = true) {
  if (!isFocusAvailable(element)) return false;
  element.focus({preventScroll});
  return element === element.ownerDocument.activeElement;
}

// -1 represents no current stop (including focus outside the dialog).
export function cycleTabIndex(index, count, backward = false) {
  if (!count) return -1;
  if (index < 0 || index >= count) return backward ? count - 1 : 0;
  return (index + (backward ? -1 : 1) + count) % count;
}

export function trapTab(event, dialog) {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const stops = tabStops(dialog);
  const active = dialog.ownerDocument.activeElement;
  const index = stops.indexOf(active);
  // A purchased upgrade can leave focus on its heading (tabindex=-1).
  // Continue from its DOM position, rather than jumping back to the header.
  if (index < 0 && dialog.contains(active) && active !== dialog) {
    const direction = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    const ordered = event.shiftKey ? [...stops].reverse() : stops;
    const next = ordered.find(stop => active.compareDocumentPosition(stop) & direction);
    if (next && focusIfAvailable(next, false)) return;
  }
  const next = stops[cycleTabIndex(index, stops.length, event.shiftKey)];
  if (!focusIfAvailable(next, false)) dialog.focus();
}
