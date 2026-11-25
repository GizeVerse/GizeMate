// Display names (ADR 0004 §9; GizeMate rename). Only what the user reads comes from here: UI strings, window
// titles, the tray tooltip, menus, dialogs and notices. Persistent identifiers (app id, userData
// folder, executable names, scheme, ...) are in identity.ts and never follow these names.

export const BRAND = Object.freeze({
  /** The platform the character belongs to. */
  platform: 'GizeVerse',
  /** The product name shown in the app (a universe of companions; the cat is one of them). */
  product: 'GizeMate',
  /**
   * The name Windows shows for the installed app: the Start menu and desktop shortcuts, Settings › Apps ›
   * Installed apps and Task Manager › Startup apps. Since 1.6.0 it is the product name: the installer sets the
   * shortcut and uninstall names, and build/afterSign.cjs sets the version strings and the installer's name.
   * Frozen identifiers (productName, app id, folders, executable) are not display names (identity.ts). Text
   * that tells the user what to find or click in Windows names this, not `product`, so the two can differ
   * again if a rename is ever staged.
   */
  installedName: 'GizeMate',
} as const);

export type Brand = typeof BRAND;
