/**
 * Every address that leads out of the app: the project's repository, its
 * downloads, its phone listing, its update feed and its mail. This is the one
 * file to change when one of them moves.
 *
 * An address that is null does not exist yet. Whatever would show it hides
 * itself, so nobody is ever sent to another project's app, mailbox or updates.
 */

/** The public home of this version's source, which AGPL-3.0 section 13 has the app offer. */
export const SOURCE_URL = 'https://github.com/soubarnak/bong-doodle'

/** Who made the original and under what terms. */
export const NOTICE_URL = `${SOURCE_URL}/blob/main/NOTICE`

export const WEBSITE_URL = 'https://github.com/soubarnak/bong-doodle'

/** The page listing every release of the desktop app. */
export const DOWNLOAD_URL: string | null = `${SOURCE_URL}/releases`

type Desktop = 'macos' | 'windows' | 'linux'

/** One installer per desktop, each a link that starts the download. */
export const INSTALLER_URLS: Readonly<Record<Desktop, string | null>> = { macos: null, windows: null, linux: null }

/** The App Store's number for the iPhone and iPad app, as in its listing's address. */
export const IOS_APP_ID: string | null = null

/** The signed update feed the desktop app reads through `GET /desktop/latest.json`. */
export const DESKTOP_UPDATE_FEED: string | null = null

/** Where paying customers write for priority support: a mailto: link. */
export const PRIORITY_SUPPORT: string | null = null

/** Where someone asks about the Enterprise plan. */
export const ENTERPRISE_CONTACT: string | null = null
