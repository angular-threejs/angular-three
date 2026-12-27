import * as THREE from 'three';

interface GuardRecord<T> {
	original: T;
	refs: number;
}

const toneMappingGuards = new WeakMap<THREE.WebGLRenderer, GuardRecord<THREE.ToneMapping>>();
const autoClearGuards = new WeakMap<THREE.WebGLRenderer, GuardRecord<boolean>>();

/**
 * Ref-counted guard that forces `gl.toneMapping = THREE.NoToneMapping` while at least one
 * composer is active. Restores the original tone mapping on final release only if
 * `gl.toneMapping` still equals `THREE.NoToneMapping`.
 */
export function acquireToneMappingGuard(gl: THREE.WebGLRenderer): () => void {
	const existing = toneMappingGuards.get(gl);
	if (existing) {
		existing.refs += 1;
	} else {
		toneMappingGuards.set(gl, { original: gl.toneMapping, refs: 1 });
		gl.toneMapping = THREE.NoToneMapping;
	}

	let released = false;
	return () => {
		if (released) return;
		released = true;

		const current = toneMappingGuards.get(gl);
		if (!current) return;

		current.refs -= 1;
		if (current.refs <= 0) {
			toneMappingGuards.delete(gl);
			if (gl.toneMapping === THREE.NoToneMapping) {
				gl.toneMapping = current.original;
			}
		}
	};
}

/**
 * Ref-counted guard that forces `gl.autoClear = false` while at least one composer is active.
 * Restores the original `autoClear` value on final release only if `gl.autoClear` is still `false`.
 */
export function acquireAutoClearGuard(gl: THREE.WebGLRenderer): () => void {
	const existing = autoClearGuards.get(gl);
	if (existing) {
		existing.refs += 1;
	} else {
		autoClearGuards.set(gl, { original: gl.autoClear, refs: 1 });
		gl.autoClear = false;
	}

	let released = false;
	return () => {
		if (released) return;
		released = true;

		const current = autoClearGuards.get(gl);
		if (!current) return;

		current.refs -= 1;
		if (current.refs <= 0) {
			autoClearGuards.delete(gl);
			if (gl.autoClear === false) {
				gl.autoClear = current.original;
			}
		}
	};
}

/**
 * Runs `fn` while preserving `gl.autoClear` and restoring the exact previous value in `finally`.
 * Prevents `new EffectComposer(gl, ...)` from leaving `gl.autoClear = false` without interfering
 * with persistent enabled guards or external `gl.autoClear` mutations.
 */
export function withPreservedAutoClear<T>(gl: THREE.WebGLRenderer, fn: () => T): T {
	const previousAutoClear = gl.autoClear;
	try {
		return fn();
	} finally {
		gl.autoClear = previousAutoClear;
	}
}
