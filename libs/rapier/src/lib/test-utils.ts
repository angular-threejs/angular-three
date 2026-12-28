import { ComponentRef, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import RAPIER from '@dimforge/rapier3d-compat';
import { NgtTestBed } from 'angular-three/testing';
import { NgtrPhysics } from './physics';

let rapierInitPromise: Promise<void> | null = null;

export function ensureRapierInitialized(): Promise<void> {
	if (!rapierInitPromise) {
		rapierInitPromise = RAPIER.init();
	}
	return rapierInitPromise;
}

export async function flushScene(fixture: ComponentFixture<unknown>, passes = 2): Promise<void> {
	for (let i = 0; i < passes; i++) {
		fixture.detectChanges();
		TestBed.flushEffects();
		await Promise.resolve();
	}
}

export async function waitForRapier(
	physics: NgtrPhysics,
	fixture: ComponentFixture<unknown>,
	timeoutMs = 5000,
): Promise<typeof RAPIER> {
	const deadline = Date.now() + timeoutMs;
	let loaded = physics.rapier();
	while (!loaded) {
		if (Date.now() > deadline) {
			throw new Error('[Rapier Test] Timed out waiting for NgtrPhysics.rapier() to resolve.');
		}
		await new Promise((resolve) => setTimeout(resolve, 5));
		fixture.detectChanges();
		TestBed.flushEffects();
		loaded = physics.rapier();
	}
	return loaded;
}

export type MountRapierSceneOptions = Parameters<typeof NgtTestBed.create>[1] & {
	waitForRapier?: boolean;
};

export type MountedRapierScene<T> = Omit<ReturnType<typeof NgtTestBed.create>, 'sceneGraphComponentRef'> & {
	sceneGraphComponentRef: ComponentRef<T>;
	physics: NgtrPhysics;
	flush: (passes?: number) => Promise<void>;
	destroy: () => void;
};

export async function mountRapierScene<T>(
	SceneComponent: Type<T>,
	options: MountRapierSceneOptions = {},
): Promise<MountedRapierScene<T>> {
	await ensureRapierInitialized();

	const { waitForRapier: shouldWait = true, ...testBedOptions } = options;
	const testBed = NgtTestBed.create(SceneComponent, testBedOptions);
	const physicsDebugEl = testBed.fixture.debugElement.query((el) => el.providerTokens.includes(NgtrPhysics));
	const physics = physicsDebugEl?.componentInstance as NgtrPhysics | undefined;

	if (!physics) {
		testBed.fixture.destroy();
		throw new Error('[Rapier Test] SceneComponent did not render <ngtr-physics>.');
	}

	if (shouldWait) {
		await waitForRapier(physics, testBed.fixture);
		await flushScene(testBed.fixture, 3);
	}

	let destroyed = false;
	const destroy = () => {
		if (destroyed) return;
		destroyed = true;
		testBed.fixture.destroy();
	};

	return {
		...testBed,
		sceneGraphComponentRef: testBed.sceneGraphComponentRef as unknown as ComponentRef<T>,
		physics,
		flush: (passes = 2) => flushScene(testBed.fixture, passes),
		destroy,
	};
}
