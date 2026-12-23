/** Pero uchli siyoh ruchka. Uchi (0,0,0) da, tanasi +y bo'ylab. */
import { Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector2, Vector3 } from "../vendor/three.js";

const lathe = (points, material) => {
  const mesh = new Mesh(new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), 40), material);
  mesh.castShadow = true;
  return mesh;
};

export const createPen = () => {
  const gold = new MeshStandardMaterial({ color: "#e9b75d", metalness: 1, roughness: 0.24 });
  const lacquer = new MeshPhysicalMaterial({ color: "#1b0509", roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });
  const pen = new Group();
  const nib = lathe([[0.003, 0], [0.012, 0.05], [0.036, 0.17], [0.046, 0.26], [0.04, 0.32]], gold);
  nib.scale.z = 0.42;
  pen.add(
    nib,
    lathe([[0.034, 0.27], [0.05, 0.3], [0.057, 0.42], [0.066, 0.62], [0.069, 0.66]], lacquer),
    lathe([[0.069, 0.655], [0.076, 0.665], [0.076, 0.7], [0.07, 0.71]], gold),
    lathe([[0.07, 0.705], [0.084, 0.8], [0.09, 1.2], [0.088, 1.75], [0.076, 2.15]], lacquer),
    lathe([[0.076, 2.145], [0.082, 2.155], [0.082, 2.185], [0.074, 2.195]], gold),
    lathe([[0.074, 2.19], [0.066, 2.32], [0.042, 2.4], [0.001, 2.43]], lacquer),
  );
  // O'ng qo'lda ushlangandek qiya.
  pen.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0.62, -0.26, 0.74).normalize());
  pen.visible = false;
  return pen;
};
