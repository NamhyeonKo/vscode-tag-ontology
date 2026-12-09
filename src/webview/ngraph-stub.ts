/** Stands in for ngraph.forcelayout, which three-forcegraph imports; the 3D view runs d3 only and CSP disallows new Function. */
export default function forcelayout(): never {
  throw new Error('The ngraph layout engine is not bundled with Tag Ontology.');
}
