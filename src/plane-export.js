// Fit a plane using physical dimensions, including anisotropic voxel spacing.
export function planeExportRect(axes, order, box = 512) {
  const [a, b] = order.map(index => axes[index]);
  const width = a.length * a.mm, height = b.length * b.mm;
  const scale = box / Math.max(width, height);
  return { x: (box-width*scale)/2, y: (box-height*scale)/2,
    width: width*scale, height: height*scale };
}
