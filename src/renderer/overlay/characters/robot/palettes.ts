// The robot's colour schemes. Every body is light or mid-toned with a dark outline, so it separates
// from a white window and from a near-black desktop; the face lights on a dark screen in all of them.
export interface RobotPalette {
  readonly body: string;
  readonly shade: string;
  readonly light: string;
  readonly outline: string;
  /** Joints, feet and the ear dial. */
  readonly accent: string;
  /** The visor screen. */
  readonly screen: string;
  /** Eyes, mouth, scan line and antenna light. */
  readonly led: string;
  /** The unlit antenna bulb and battery cells. */
  readonly ledDim: string;
  readonly glint: string;
  readonly blush: string;
}

export const ROBOT_PALETTES: Readonly<Record<string, RobotPalette>> = Object.freeze({
  steel: { body: '#bccbd9', shade: '#93a7bb', light: '#e6eff6', outline: '#232f3c', accent: '#5a7690', screen: '#15222f', led: '#7ff3ff', ledDim: '#2f6874', glint: '#ffffff', blush: '#ff8fab' },
  sunny: { body: '#f4cf5e', shade: '#d4a93a', light: '#fcebaa', outline: '#3c2c0a', accent: '#c46a2c', screen: '#241d0e', led: '#fff4a8', ledDim: '#76662a', glint: '#ffffff', blush: '#ff8a75' },
  coral: { body: '#f4a89c', shade: '#d68278', light: '#fcd6ce', outline: '#401f1b', accent: '#a85a64', screen: '#291517', led: '#ffe3d4', ledDim: '#7a4a48', glint: '#ffffff', blush: '#ff6f8e' },
  mint: { body: '#aadfc6', shade: '#80bfa3', light: '#d8f4e8', outline: '#143628', accent: '#4f8d78', screen: '#0f221a', led: '#c8ffe4', ledDim: '#336b52', glint: '#ffffff', blush: '#ff9aa2' },
});

export function getRobotPalette(skin: string): RobotPalette {
  return Object.prototype.hasOwnProperty.call(ROBOT_PALETTES, skin) ? ROBOT_PALETTES[skin]! : ROBOT_PALETTES.steel!;
}
