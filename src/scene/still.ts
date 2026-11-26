import still from "../assets/blackhole-still.webp";

/** Point --still at the prebaked render (index.css paints it); only pages that show it ever request the file. */
export function setStill(on: boolean) {
  const s = document.documentElement.style;
  if (on) s.setProperty("--still", `url("${still}")`);
  else s.removeProperty("--still");
}
