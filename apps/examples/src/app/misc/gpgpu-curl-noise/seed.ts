import * as THREE from 'three';

function createRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function createCurlSeedTexture(size: number, radius = 128, seed = 1337): THREE.DataTexture {
	const count = size * size;
	const data = new Float32Array(count * 4);
	const point = new THREE.Vector3();
	const random = createRandom(seed);

	for (let i = 0; i < count; i++) {
		let lengthSq = 0;
		do {
			point.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1);
			lengthSq = point.lengthSq();
		} while (lengthSq === 0 || lengthSq > 1);

		point.normalize().multiplyScalar(radius);

		const offset = i * 4;
		data[offset] = point.x;
		data[offset + 1] = point.y;
		data[offset + 2] = point.z;
		data[offset + 3] = 1.0;
	}

	const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
	texture.needsUpdate = true;
	return texture;
}
