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
