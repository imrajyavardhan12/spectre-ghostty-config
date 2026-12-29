/**
 * The picture that stands in for `background-image`: a page can't open a file by its path. Its sides differ, so that
 * each way to fit and place it looks different.
 */

const WIDTH = 360;
const HEIGHT = 240;

function paint(context: CanvasRenderingContext2D) {
  const sky = context.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, "#2b2d5b");
  sky.addColorStop(0.55, "#a4507a");
  sky.addColorStop(0.8, "#e58a5f");
  context.fillStyle = sky;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = "#ffd58a";
  context.beginPath();
  context.arc(262, 118, 30, 0, 2 * Math.PI);
  context.fill();

  for (const [color, ridge] of [
    ["#6a3f73", [[0, 168], [70, 112], [128, 158], [196, 124], [280, 176], [360, 138]]],
    ["#3d2c57", [[0, 196], [54, 166], [120, 204], [210, 160], [300, 208], [360, 182]]],
    ["#211b38", [[0, 222], [90, 196], [180, 226], [270, 202], [360, 220]]],
  ] as const) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, HEIGHT);
    for (const [x, y] of ridge) context.lineTo(x, y);
    context.lineTo(WIDTH, HEIGHT);
    context.fill();
  }
}

let picture: HTMLCanvasElement | null = null;

export function getSamplePicture(): HTMLCanvasElement | null {
  if (picture) return picture;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return null;
  paint(context);
  picture = canvas;
  return picture;
}
