/**
 * Single-intent camera switching shared by keyboard and pointer controls.
 * No menu-selection round trip is required for the common path.
 */
export const CAMERA_CYCLE=Object.freeze(["table","dice","cards","player"]);

export function nextCameraView(current){
  const index=CAMERA_CYCLE.indexOf(current);
  return CAMERA_CYCLE[(index+1+CAMERA_CYCLE.length)%CAMERA_CYCLE.length];
}
