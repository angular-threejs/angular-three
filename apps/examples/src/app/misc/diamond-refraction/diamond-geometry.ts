import * as THREE from 'three';

export function createBrilliantDiamondGeometry(): THREE.BufferGeometry {
	// classic 8-fold 57-facet round brilliant cut:
	// 1 table + 8 star + 8 bezel (kite) + 16 upper-girdle + 16 lower-girdle + 8 pavilion main = 57 facets (+ 16 girdle)
	const folds = 8;
	const majorStep = (Math.PI * 2) / folds;
	const halfStep = majorStep / 2;

	const ring = (radius: number, y: number, count: number) => {
		const step = (Math.PI * 2) / count;
		return Array.from({ length: count }, (_, i) => {
			const angle = i * step;
			return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
		});
	};

	const tableCenter = new THREE.Vector3(0, 0.26, 0);
	const tableRing = ring(0.38, 0.26, folds);
	const girdleTop = ring(0.7, 0.02, folds * 2);
	const girdleBottom = ring(0.7, -0.02, folds * 2);
	const culetApex = new THREE.Vector3(0, -0.58, 0);

	// solve star & lower-girdle heights analytically so each 4-vertex bezel/pavilion kite lies in one plane (1 facet normal)
	const crownMidRadius = 0.56;
	const pavilionMidRadius = 0.44;
	const yStar = 0.26 + ((crownMidRadius * Math.cos(halfStep) - 0.38) / (0.7 - 0.38)) * (0.02 - 0.26);
	const yLower = -0.02 + ((pavilionMidRadius * Math.cos(halfStep) - 0.7) / (0 - 0.7)) * (-0.58 - -0.02);

	const starRing: THREE.Vector3[] = [];
	const lowerGirdleRing: THREE.Vector3[] = [];
	for (let i = 0; i < folds; i++) {
		const midAngle = i * majorStep + halfStep;
		const cos = Math.cos(midAngle);
		const sin = Math.sin(midAngle);
		starRing.push(new THREE.Vector3(cos * crownMidRadius, yStar, sin * crownMidRadius));
		lowerGirdleRing.push(new THREE.Vector3(cos * pavilionMidRadius, yLower, sin * pavilionMidRadius));
	}

	const positions: number[] = [];
	const indices: number[] = [];

	const center = new THREE.Vector3(0, 0, 0);
	const ab = new THREE.Vector3();
	const ac = new THREE.Vector3();
	const normal = new THREE.Vector3();
	const toCentroid = new THREE.Vector3();

	const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
		ab.subVectors(b, a);
		ac.subVectors(c, a);
		normal.crossVectors(ab, ac);

		toCentroid
			.copy(a)
			.add(b)
			.add(c)
			.multiplyScalar(1 / 3)
			.sub(center);

		// enforce outward-facing CCW winding
		let v1 = b;
		let v2 = c;
		if (normal.dot(toCentroid) < 0) {
			v1 = c;
			v2 = b;
		}

		// duplicate vertices per flat facet with sequential indices so geometry.index !== null
		const baseIndex = positions.length / 3;
		positions.push(a.x, a.y, a.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
		indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
	};

	for (let i = 0; i < folds; i++) {
		const prev = (i + folds - 1) % folds;
		const next = (i + 1) % folds;
		const gMajor = i * 2;
		const gMinor = i * 2 + 1;
		const gNextMajor = (gMajor + 2) % (folds * 2);

		// 1 octagonal table (8 coplanar triangles sharing normal +Y)
		pushTri(tableCenter, tableRing[next], tableRing[i]);

		// 8 star facets
		pushTri(tableRing[i], tableRing[next], starRing[i]);

		// 8 coplanar bezel kite facets (2 triangles each sharing 1 normal)
		pushTri(tableRing[i], starRing[prev], girdleTop[gMajor]);
		pushTri(tableRing[i], girdleTop[gMajor], starRing[i]);

		// 16 upper-girdle facets (2 per fold)
		pushTri(starRing[i], girdleTop[gMajor], girdleTop[gMinor]);
		pushTri(starRing[i], girdleTop[gMinor], girdleTop[gNextMajor]);

		// 16 girdle facets (2 quads per fold)
		pushTri(girdleTop[gMajor], girdleTop[gMinor], girdleBottom[gMinor]);
		pushTri(girdleTop[gMajor], girdleBottom[gMinor], girdleBottom[gMajor]);
		pushTri(girdleTop[gMinor], girdleTop[gNextMajor], girdleBottom[gNextMajor]);
		pushTri(girdleTop[gMinor], girdleBottom[gNextMajor], girdleBottom[gMinor]);

		// 16 lower-girdle facets (2 per fold)
		pushTri(girdleBottom[gMajor], girdleBottom[gMinor], lowerGirdleRing[i]);
		pushTri(girdleBottom[gMinor], girdleBottom[gNextMajor], lowerGirdleRing[i]);

		// 8 coplanar pavilion main kite facets (2 triangles each sharing 1 normal)
		pushTri(girdleBottom[gMajor], lowerGirdleRing[prev], culetApex);
		pushTri(girdleBottom[gMajor], culetApex, lowerGirdleRing[i]);
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setIndex(indices);
	geometry.computeVertexNormals();
	geometry.computeBoundingSphere();

	return geometry;
}
