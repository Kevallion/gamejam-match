/**
 * Where each entry point leads (SQUAD-CHAT-ACCESS). One place so the dashboard, the dock and the
 * manage page agree. ?tab=chat opens the Chat tab below lg; from lg the chat is always on screen.
 */
export const squadSpaceHref = (teamId: string) => `/teams/${teamId}`
export const squadChatHref = (teamId: string) => `/teams/${teamId}?tab=chat`