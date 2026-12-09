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
 * every other page keep the neo shadow. Portalled dialogs sit outside the wrapper, so the squad
 * dialogs (claim, leave, Discord) add this class to their own content.
 */
export const SQUAD_FLAT_SURFACE =
  "[&_*]:shadow-none [&_[data-slot=card]]:border-border [&_[data-slot=button]]:border-input dark:[&_[data-slot=button]]:border-muted-foreground [&_[data-slot=button]:hover]:border-ring [&_[data-slot=button]:active]:translate-y-px"

/**
 * Squad space, below lg only: the app shell already reserves room for the mobile hotbar twice
 * (padding-bottom on main#main-content and the .app-shell-hotbar-spacer after it). With the squad
 * action bar added, the end of the scroll pushed the last rows under the sticky hero at 320 px.
 * Rendered only by the squad space (team-page-client), so other pages keep the shell spacing.
 */
export const SQUAD_MOBILE_SHELL_RESERVE_CSS = `@media (max-width: 1023px) {
  main#main-content:has([data-squad-action-dock]) { padding-bottom: 0; }
  main#main-content:has([data-squad-action-dock]) > .app-shell-hotbar-spacer { display: none; }
}`

/**
 * Squad space, lg and up: main#main-content's padding-bottom already clears the fixed hotbar / desktop
 * dock, so the extra .app-shell-hotbar-spacer only added an empty scroll below the chat column.
 */
export const SQUAD_DESKTOP_SHELL_RESERVE_CSS = `@media (min-width: 1024px) {
  main#main-content:has([data-squad-action-dock]) > .app-shell-hotbar-spacer { display: none; }
}`
