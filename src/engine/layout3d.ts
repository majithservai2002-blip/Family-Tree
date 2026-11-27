import type {
  FamilyArchive,
  LayoutNode,
  LayoutUnion,
  LineageLayout,
  Person,
  Union,
  Vec3,
  VisibleSubgraph,
} from '../types/lineage';

export const LAYOUT_CONSTANTS = {
  FRAME_WIDTH: 1.94,
  FRAME_HEIGHT: 2.46,
  SPOUSE_SPACING: 2.74,
  CLUSTER_GAP: 3.45,
  COMPONENT_GAP: 5.4,
  TIER_HEIGHT: 4.85,
  TIER_STEP_Z: 0.72,
  MIN_ARC_RADIUS: 26,
  MAX_HALF_ANGLE: 1.12,
} as const;

interface PartnerCluster {
  id: string;
  memberIds: string[];
  desiredX: number;
}

function comparePeopleOrder(a: Person | undefined, b: Person | undefined): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const yearA = a.birthYear ?? 9999;
  const yearB = b.birthYear ?? 9999;
  if (yearA !== yearB) return yearA - yearB;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id.localeCompare(b.id);
}

/**
 * Partition visible people into connected components (linked by parent-child or union edges),
 * and compute deterministic integer generation indices within each component.
 */
function computeGenerations(
  archive: FamilyArchive,
  visiblePersonIds: Set<string>,
  visibleUnions: Union[],
): {
  generations: Map<string, number>;
  components: string[][];
} {
  const adj = new Map<string, Array<{ neighborId: string; delta: number }>>();
  for (const id of visiblePersonIds) {
    adj.set(id, []);
  }

  for (const union of visibleUnions) {
    const partners = union.partnerIds.filter((id) => visiblePersonIds.has(id));
    const children = union.childIds.filter((id) => visiblePersonIds.has(id));

    // Partners share the same generation (delta 0)
    for (let i = 0; i < partners.length; i++) {
      for (let j = i + 1; j < partners.length; j++) {
        adj.get(partners[i])?.push({ neighborId: partners[j], delta: 0 });
        adj.get(partners[j])?.push({ neighborId: partners[i], delta: 0 });
      }
    }

    // Parents -> children (delta +1)
    for (const pId of partners) {
      for (const cId of children) {
        adj.get(pId)?.push({ neighborId: cId, delta: 1 });
        adj.get(cId)?.push({ neighborId: pId, delta: -1 });
      }
    }

    // Siblings in a parentless union share generation (delta 0)
    if (partners.length === 0 && children.length > 1) {
      for (let i = 1; i < children.length; i++) {
        adj.get(children[0])?.push({ neighborId: children[i], delta: 0 });
        adj.get(children[i])?.push({ neighborId: children[0], delta: 0 });
      }
    }
  }

  const visited = new Set<string>();
  const generations = new Map<string, number>();
  const components: string[][] = [];

  const sortedAllIds = Array.from(visiblePersonIds).sort((aId, bId) =>
    comparePeopleOrder(archive.people[aId], archive.people[bId]),
  );

  for (const startId of sortedAllIds) {
    if (visited.has(startId)) continue;

    const compIds: string[] = [];
    const queue: string[] = [startId];
    visited.add(startId);
    generations.set(startId, 0);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      compIds.push(cur);
      const curGen = generations.get(cur) ?? 0;

      for (const edge of adj.get(cur) ?? []) {
        if (!visited.has(edge.neighborId)) {
          visited.add(edge.neighborId);
          generations.set(edge.neighborId, curGen + edge.delta);
          queue.push(edge.neighborId);
        }
      }
    }

    // Enforce downward parent->child monotonicity and equal partner generations
    const maxPasses = compIds.length * 2 + 4;
    for (let pass = 0; pass < maxPasses; pass++) {
      let changed = false;
      for (const union of visibleUnions) {
        const partners = union.partnerIds.filter((id) => generations.has(id));
        const children = union.childIds.filter((id) => generations.has(id));

        if (partners.length > 1) {
          let maxPGen = -Infinity;
          for (const p of partners) {
            maxPGen = Math.max(maxPGen, generations.get(p)!);
          }
          for (const p of partners) {
            if (generations.get(p)! < maxPGen) {
              generations.set(p, maxPGen);
              changed = true;
            }
          }
        }

        if (partners.length > 0 && children.length > 0) {
          let maxPGen = -Infinity;
          for (const p of partners) {
            maxPGen = Math.max(maxPGen, generations.get(p)!);
          }
          for (const c of children) {
            if (generations.get(c)! <= maxPGen) {
              generations.set(c, maxPGen + 1);
              changed = true;
            }
          }
        }
      }
      if (!changed) break;
    }

    // Normalize component so minimum generation starts at 0
    let minCompGen = Infinity;
    for (const id of compIds) {
      minCompGen = Math.min(minCompGen, generations.get(id)!);
    }
    for (const id of compIds) {
      generations.set(id, generations.get(id)! - minCompGen);
    }

    components.push(compIds);
  }

  return { generations, components };
}

/**
 * Group individuals at a given generation into ordered spouse/partner clusters
 * so partners always remain adjacent without crossing union lines.
 */
function buildPartnerClustersForLayer(
  layerIds: string[],
  visibleUnions: Union[],
  xPositions: Map<string, number>,
  archive: FamilyArchive,
): PartnerCluster[] {
  const layerSet = new Set(layerIds);
  const partnerAdj = new Map<string, string[]>();
  for (const id of layerIds) partnerAdj.set(id, []);

  for (const union of visibleUnions) {
    const partnersInLayer = union.partnerIds.filter((id) => layerSet.has(id));
    if (partnersInLayer.length >= 2) {
      const [a, b] = partnersInLayer;
      if (!partnerAdj.get(a)!.includes(b)) partnerAdj.get(a)!.push(b);
      if (!partnerAdj.get(b)!.includes(a)) partnerAdj.get(b)!.push(a);
    }
  }

  const visited = new Set<string>();
  const clusters: PartnerCluster[] = [];

  const sortedLayer = [...layerIds].sort((a, b) => {
    const xa = xPositions.get(a) ?? 0;
    const xb = xPositions.get(b) ?? 0;
    if (Math.abs(xa - xb) > 1e-4) return xa - xb;
    return comparePeopleOrder(archive.people[a], archive.people[b]);
  });

  for (const id of sortedLayer) {
    if (visited.has(id)) continue;

    // Collect connected component of partner links
    const group: string[] = [];
    const stack: string[] = [id];
    visited.add(id);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      group.push(cur);
      for (const n of partnerAdj.get(cur) ?? []) {
        if (!visited.has(n)) {
          visited.add(n);
          stack.push(n);
        }
      }
    }

    let orderedGroup: string[];
    if (group.length <= 2) {
      orderedGroup = group.sort((a, b) => {
        const xa = xPositions.get(a) ?? 0;
        const xb = xPositions.get(b) ?? 0;
        if (Math.abs(xa - xb) > 1e-4) return xa - xb;
        return comparePeopleOrder(archive.people[a], archive.people[b]);
      });
    } else {
      // Arrange chains so hub person with multiple partners sits centrally between spouses
      const hub = [...group].sort(
        (a, b) => (partnerAdj.get(b)?.length ?? 0) - (partnerAdj.get(a)?.length ?? 0),
      )[0];
      const neighbors = (partnerAdj.get(hub) ?? []).sort((a, b) =>
        comparePeopleOrder(archive.people[a], archive.people[b]),
      );
      const arranged: string[] = [hub];
      const placed = new Set<string>([hub]);

      neighbors.forEach((n, idx) => {
        if (placed.has(n)) return;
        placed.add(n);
        if (idx % 2 === 0) {
          arranged.push(n);
        } else {
          arranged.unshift(n);
        }
      });
      for (const extra of group) {
        if (!placed.has(extra)) {
          placed.add(extra);
          arranged.push(extra);
        }
      }
      orderedGroup = arranged;
    }

    const avgX =
      orderedGroup.reduce((sum, mId) => sum + (xPositions.get(mId) ?? 0), 0) /
      orderedGroup.length;

    clusters.push({
      id: orderedGroup.join('|'),
      memberIds: orderedGroup,
      desiredX: avgX,
    });
  }

  return clusters;
}

function packClustersOnLayer(
  clusters: PartnerCluster[],
  xPositions: Map<string, number>,
): void {
  if (clusters.length === 0) return;

  clusters.sort((a, b) => a.desiredX - b.desiredX);

  const clusterWidths = clusters.map((c) =>
    Math.max(0, c.memberIds.length - 1) * LAYOUT_CONSTANTS.SPOUSE_SPACING,
  );

  // Place each cluster centered at its desiredX first
  const leftEdges = clusters.map((c, idx) => c.desiredX - clusterWidths[idx] / 2);

  // Enforce strict minimum horizontal clearance left-to-right
  for (let i = 1; i < clusters.length; i++) {
    const prevRight = leftEdges[i - 1] + clusterWidths[i - 1];
    const minLeft = prevRight + LAYOUT_CONSTANTS.CLUSTER_GAP;
    if (leftEdges[i] < minLeft) {
      leftEdges[i] = minLeft;
    }
  }

  // Gentle re-centering around average desiredX without violating clearance
  const desiredMean =
    clusters.reduce((sum, c) => sum + c.desiredX, 0) / clusters.length;
  const actualCenters = clusters.map((_, idx) => leftEdges[idx] + clusterWidths[idx] / 2);
  const actualMean =
    actualCenters.reduce((sum, c) => sum + c, 0) / actualCenters.length;
  const shift = desiredMean - actualMean;

  for (let i = 0; i < clusters.length; i++) {
    const clusterLeft = leftEdges[i] + shift;
    clusters[i].memberIds.forEach((mId, mIdx) => {
      xPositions.set(mId, clusterLeft + mIdx * LAYOUT_CONSTANTS.SPOUSE_SPACING);
    });
  }
}

export function computeLineageLayout(
  archive: FamilyArchive,
  visible: VisibleSubgraph,
): LineageLayout {
  const visiblePersonIds = visible.visiblePersonIds;
  if (visiblePersonIds.size === 0) {
    return {
      nodes: {},
      unions: {},
      generations: [],
      bounds: {
        minX: -4,
        maxX: 4,
        minY: -3,
        maxY: 3,
        minZ: -2,
        maxZ: 2,
        center: { x: 0, y: 0, z: 0 },
        radius: 6,
      },
    };
  }

  const visibleUnions = Array.from(visible.visibleUnionIds)
    .map((id) => archive.unions[id])
    .filter((u): u is Union => Boolean(u));

  const { generations, components } = computeGenerations(
    archive,
    visiblePersonIds,
    visibleUnions,
  );

  const xPositions = new Map<string, number>();

  // Layout each connected component independently first, then pack components side by side
  let componentCursorX = 0;

  for (const compIds of components) {
    const compSet = new Set(compIds);
    const compUnions = visibleUnions.filter(
      (u) =>
        u.partnerIds.some((id) => compSet.has(id)) ||
        u.childIds.some((id) => compSet.has(id)),
    );

    const layerMap = new Map<number, string[]>();
    let maxGen = 0;
    for (const id of compIds) {
      const g = generations.get(id) ?? 0;
      maxGen = Math.max(maxGen, g);
      if (!layerMap.has(g)) layerMap.set(g, []);
      layerMap.get(g)!.push(id);
    }

    // Initial deterministic X placement per generation
    for (let g = 0; g <= maxGen; g++) {
      const layer = (layerMap.get(g) ?? []).sort((a, b) =>
        comparePeopleOrder(archive.people[a], archive.people[b]),
      );
      layer.forEach((id, idx) => {
        xPositions.set(id, (idx - (layer.length - 1) / 2) * LAYOUT_CONSTANTS.CLUSTER_GAP);
      });
    }

    // Precompute parent-union and child-union lookup for barycenter sweeps
    const childUnionsOf = new Map<string, Union[]>();
    for (const id of compIds) childUnionsOf.set(id, []);
    for (const u of compUnions) {
      for (const p of u.partnerIds) {
        if (compSet.has(p)) childUnionsOf.get(p)?.push(u);
      }
    }

    // Iterative top-down & bottom-up barycenter + collision-packing sweeps
    for (let iter = 0; iter < 5; iter++) {
      // Top-down pass: pull children toward their parental union midpoint
      for (let g = 0; g <= maxGen; g++) {
        const layer = layerMap.get(g) ?? [];
        const clusters = buildPartnerClustersForLayer(
          layer,
          compUnions,
          xPositions,
          archive,
        );

        for (const cluster of clusters) {
          const parentTargets: number[] = [];
          for (const mId of cluster.memberIds) {
            const person = archive.people[mId];
            if (person?.parentUnionId && visible.visibleUnionIds.has(person.parentUnionId)) {
              const pUnion = archive.unions[person.parentUnionId];
              if (pUnion) {
                const visibleParents = pUnion.partnerIds.filter((pid) => compSet.has(pid));
                if (visibleParents.length > 0) {
                  const meanP =
                    visibleParents.reduce((s, pid) => s + (xPositions.get(pid) ?? 0), 0) /
                    visibleParents.length;
                  // Keep sibling order stable using small birth-order tie-breaker
                  const sibs = pUnion.childIds.filter((cid) => compSet.has(cid));
                  const sibIdx = sibs.indexOf(mId);
                  const sibOffset =
                    sibs.length > 1 ? (sibIdx - (sibs.length - 1) / 2) * 0.45 : 0;
                  parentTargets.push(meanP + sibOffset);
                } else {
                  // Parentless sibling union: gently keep siblings side-by-side at the same tier
                  const sibs = pUnion.childIds.filter((cid) => compSet.has(cid));
                  if (sibs.length > 1) {
                    const meanSib =
                      sibs.reduce((s, cid) => s + (xPositions.get(cid) ?? 0), 0) / sibs.length;
                    const sibIdx = sibs.indexOf(mId);
                    const sibOffset = (sibIdx - (sibs.length - 1) / 2) * LAYOUT_CONSTANTS.CLUSTER_GAP;
                    parentTargets.push(meanSib + sibOffset);
                  }
                }
              }
            }
          }
          if (parentTargets.length > 0) {
            cluster.desiredX =
              parentTargets.reduce((a, b) => a + b, 0) / parentTargets.length;
          }
        }

        packClustersOnLayer(clusters, xPositions);
      }

      // Bottom-up pass: pull parents toward the midpoint of their children
      for (let g = maxGen; g >= 0; g--) {
        const layer = layerMap.get(g) ?? [];
        const clusters = buildPartnerClustersForLayer(
          layer,
          compUnions,
          xPositions,
          archive,
        );

        for (const cluster of clusters) {
          const childTargets: number[] = [];
          for (const mId of cluster.memberIds) {
            for (const u of childUnionsOf.get(mId) ?? []) {
              const kids = u.childIds.filter((cid) => compSet.has(cid));
              for (const kId of kids) {
                childTargets.push(xPositions.get(kId) ?? 0);
              }
            }
          }
          if (childTargets.length > 0) {
            const meanC =
              childTargets.reduce((a, b) => a + b, 0) / childTargets.length;
            // Blend softly on later passes to prevent wild drift
            cluster.desiredX = iter === 0 ? meanC : meanC * 0.8 + cluster.desiredX * 0.2;
          }
        }

        packClustersOnLayer(clusters, xPositions);
      }
    }

    // Shift component so it sits cleanly next to previous components without overlap
    let compMinX = Infinity;
    let compMaxX = -Infinity;
    for (const id of compIds) {
      const x = xPositions.get(id) ?? 0;
      compMinX = Math.min(compMinX, x);
      compMaxX = Math.max(compMaxX, x);
    }

    const shiftX =
      components.length === 1
        ? -(compMinX + compMaxX) / 2
        : componentCursorX - compMinX;

    for (const id of compIds) {
      xPositions.set(id, (xPositions.get(id) ?? 0) + shiftX);
    }

    componentCursorX += (compMaxX - compMinX) + LAYOUT_CONSTANTS.COMPONENT_GAP;
  }

  // Globally center X across all components
  let globalMinX = Infinity;
  let globalMaxX = -Infinity;
  let minGen = Infinity;
  let maxGen = -Infinity;

  for (const id of visiblePersonIds) {
    const x = xPositions.get(id) ?? 0;
    const g = generations.get(id) ?? 0;
    globalMinX = Math.min(globalMinX, x);
    globalMaxX = Math.max(globalMaxX, x);
    minGen = Math.min(minGen, g);
    maxGen = Math.max(maxGen, g);
  }

  const globalCenterX = (globalMinX + globalMaxX) / 2;
  for (const id of visiblePersonIds) {
    xPositions.set(id, (xPositions.get(id) ?? 0) - globalCenterX);
  }

  const maxAbsX = Math.max(
    Math.abs(globalMinX - globalCenterX),
    Math.abs(globalMaxX - globalCenterX),
    1,
  );
  const midGen = (minGen + maxGen) / 2;
  const arcRadius = Math.max(
    LAYOUT_CONSTANTS.MIN_ARC_RADIUS,
    maxAbsX / LAYOUT_CONSTANTS.MAX_HALF_ANGLE,
  );

  const mapTo3D = (flatX: number, gen: number): { position: Vec3; rotationY: number } => {
    const theta = flatX / arcRadius;
    const x = arcRadius * Math.sin(theta);
    const arcZ = arcRadius * (1 - Math.cos(theta));
    const stepZ = (gen - midGen) * LAYOUT_CONSTANTS.TIER_STEP_Z;
    const y = (midGen - gen) * LAYOUT_CONSTANTS.TIER_HEIGHT;
    return {
      position: { x, y, z: arcZ + stepZ },
      rotationY: 0,
    };
  };

  const nodes: Record<string, LayoutNode> = {};
  for (const id of visiblePersonIds) {
    const flatX = xPositions.get(id) ?? 0;
    const gen = generations.get(id) ?? 0;
    const { position, rotationY } = mapTo3D(flatX, gen);
    nodes[id] = {
      personId: id,
      generation: gen,
      flatX,
      position,
      rotationY,
    };
  }

  // Build LayoutUnions and smooth 3D Bezier curves
  const unionsLayout: Record<string, LayoutUnion> = {};
  for (const union of visibleUnions) {
    const partners = union.partnerIds.filter((id) => Boolean(nodes[id]));
    const children = union.childIds.filter((id) => Boolean(nodes[id]));

    let claspPosition: Vec3;
    let stemAnchor: Vec3;
    let partnerAnchors: Vec3[] = [];
    let unionGen = 0;

    if (partners.length >= 2) {
      const pNodes = partners
        .map((id) => nodes[id])
        .sort((a, b) => a.flatX - b.flatX);
      const n0 = pNodes[0];
      const n1 = pNodes[pNodes.length - 1];
      unionGen = n0.generation;

      const midFlatX = (n0.flatX + n1.flatX) / 2;
      const mid3D = mapTo3D(midFlatX, unionGen);
      claspPosition = {
        x: mid3D.position.x,
        y: n0.position.y - 0.16,
        z: mid3D.position.z + 0.02,
      };
      stemAnchor = {
        x: claspPosition.x,
        y: n0.position.y - 1.84,
        z: claspPosition.z + 0.08,
      };
      const span = n1.flatX - n0.flatX;
      if (span <= LAYOUT_CONSTANTS.SPOUSE_SPACING * 1.35) {
        const edgeOffset = Math.min(LAYOUT_CONSTANTS.FRAME_WIDTH / 2, span * 0.42);
        const leftEdge = mapTo3D(n0.flatX + edgeOffset, unionGen);
        const rightEdge = mapTo3D(n1.flatX - edgeOffset, unionGen);
        partnerAnchors = [
          { x: leftEdge.position.x, y: leftEdge.position.y - 0.16, z: leftEdge.position.z - 0.01 },
          { x: rightEdge.position.x, y: rightEdge.position.y - 0.16, z: rightEdge.position.z - 0.01 },
        ];
      } else {
        partnerAnchors = [
          { x: n0.position.x, y: n0.position.y - 0.16, z: n0.position.z - 0.25 },
          { x: n1.position.x, y: n1.position.y - 0.16, z: n1.position.z - 0.25 },
        ];
      }
    } else if (partners.length === 1) {
      const pNode = nodes[partners[0]];
      unionGen = pNode.generation;
      claspPosition = {
        x: pNode.position.x,
        y: pNode.position.y - 1.72,
        z: pNode.position.z,
      };
      stemAnchor = { ...claspPosition };
      partnerAnchors = [{ ...pNode.position }];
    } else {
      // Parentless sibling bracket positioned cleanly above the sibling tier (works even at gen 0)
      const cNodes = children.map((id) => nodes[id]).filter(Boolean);
      const childGen = cNodes[0]?.generation ?? 0;
      unionGen = childGen - 0.56;
      const meanFlatX =
        cNodes.reduce((s, n) => s + n.flatX, 0) / Math.max(1, cNodes.length);
      const bracketPos = mapTo3D(meanFlatX, unionGen);
      claspPosition = bracketPos.position;
      stemAnchor = { ...claspPosition };
    }

    const childCurves = children.map((childId) => {
      const childNode = nodes[childId];
      const start = stemAnchor;
      const end: Vec3 = {
        x: childNode.position.x,
        y: childNode.position.y + 1.24,
        z: childNode.position.z,
      };
      const dy = Math.max(0.5, start.y - end.y);
      const dz = end.z - start.z;
      const p1: Vec3 = {
        x: start.x,
        y: start.y - dy * 0.45,
        z: start.z + dz * 0.25,
      };
      const p2: Vec3 = {
        x: end.x,
        y: end.y + dy * 0.45,
        z: start.z + dz * 0.75,
      };
      return {
        childId,
        points: [start, p1, p2, end] as [Vec3, Vec3, Vec3, Vec3],
      };
    });

    unionsLayout[union.id] = {
      unionId: union.id,
      generation: unionGen,
      partnerIds: partners,
      childIds: children,
      claspPosition,
      stemAnchor,
      partnerAnchors,
      childCurves,
    };
  }

  // Compute spatial bounds for camera framing
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const node of Object.values(nodes)) {
    minX = Math.min(minX, node.position.x - 1.4);
    maxX = Math.max(maxX, node.position.x + 1.4);
    minY = Math.min(minY, node.position.y - 1.8);
    maxY = Math.max(maxY, node.position.y + 1.5);
    minZ = Math.min(minZ, node.position.z - 0.6);
    maxZ = Math.max(maxZ, node.position.z + 0.6);
  }
  for (const layoutUnion of Object.values(unionsLayout)) {
    if (layoutUnion.partnerIds.length === 0 && layoutUnion.childIds.length > 0) {
      maxY = Math.max(maxY, layoutUnion.claspPosition.y + 0.65);
    }
  }

  const center: Vec3 = {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
  };
  const dx = maxX - minX;
  const dy = maxY - minY;
  const dz = maxZ - minZ;
  const radius = Math.max(5.5, Math.sqrt(dx * dx + dy * dy + dz * dz) / 2);

  const uniqueGens = Array.from(new Set(generations.values())).sort((a, b) => a - b);

  return {
    nodes,
    unions: unionsLayout,
    generations: uniqueGens,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      center,
      radius,
    },
  };
}
