/**
 * SHADOW TRIAL (Wisllor, 9 Dec 2026): squad space and manage screens only.
 *
 * Put this on the page content wrapper. Every descendant loses the hard neo shadow
 * (cards, buttons, chips, chat bubbles); cards get a full-strength 1px border and
 * buttons a border that stays at least 3:1 against the surface (input colour on
 * paper, muted foreground on ink). Hover nudges the button border to the ring
 * colour, active presses the button down by 1px on top of the existing scale,
 * and focus-visible rings are untouched (Tailwind keeps ring and shadow in
 * separate variables, so shadow-none does not remove them).
 *
 * Global DS-1 tokens, the shared Button and Card defaults, the app shell and
 * every other page keep the neo shadow. Portalled dialogs also keep it.
 */
export const SQUAD_FLAT_SURFACE =
  "[&_*]:shadow-none [&_[data-slot=card]]:border-border [&_[data-slot=button]]:border-input dark:[&_[data-slot=button]]:border-muted-foreground [&_[data-slot=button]:hover]:border-ring [&_[data-slot=button]:active]:translate-y-px"
