import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import { describe, expect, it, vi } from 'vitest';
import { NgtsPresentationControls, NgtsPresentationControlsOptions } from './presentation-controls';

function createPointerEvent(type: string, init: PointerEventInit = {}): PointerEvent {
	if (typeof PointerEvent !== 'undefined') {
		return new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			isPrimary: true,
			pointerId: 1,
			pointerType: 'mouse',
			button: 0,
			...init,
		});
	}

	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		clientX: init.clientX ?? 0,
		clientY: init.clientY ?? 0,
		button: init.button ?? 0,
	}) as PointerEvent;

	Object.defineProperties(event, {
		pointerId: { value: init.pointerId ?? 1 },
		pointerType: { value: init.pointerType ?? 'mouse' },
		isPrimary: { value: init.isPrimary ?? true },
	});

	return event;
}

describe(NgtsPresentationControls.name, () => {
	function setup(initialOptions: Partial<NgtsPresentationControlsOptions> = {}) {
		const options = signal<Partial<NgtsPresentationControlsOptions>>(initialOptions);
		const starts: PointerEvent[] = [];
		const ends: PointerEvent[] = [];

		@Component({
			template: `
				<ngts-presentation-controls [options]="options()" (start)="onStart($event)" (end)="onEnd($event)">
					<ngt-mesh>
						<ngt-box-geometry />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-presentation-controls>
			`,
			imports: [NgtsPresentationControls],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class Scene {
			options = options;
			controls = viewChild.required(NgtsPresentationControls);
			onStart = (event: PointerEvent) => starts.push(event);
			onEnd = (event: PointerEvent) => ends.push(event);
		}

		const result = NgtTestBed.create(Scene, { mockCanvasOptions: { width: 1000, height: 500 } });
		const controls = result.sceneGraphComponentRef.instance.controls();
		const outer = controls.groupRef().nativeElement;
		const inner = controls.innerRef().nativeElement;

		return {
			...result,
			options,
			starts,
			ends,
			controls,
			outer,
			inner,
			flush: () => {
				result.fixture.detectChanges();
				TestBed.flushEffects();
			},
		};
	}

	it('applies initial rotation including non-zero Z and preserves Z during drag', async () => {
		const { inner, outer, fireEvent, advance } = setup({
			rotation: [0.2, 0.4, 0.6],
			position: [1, 2, 3],
			polar: [-Math.PI, Math.PI],
			damping: 0.05,
		});

		// outer receives pass-through group props without rotation
		expect(outer.position.toArray()).toEqual([1, 2, 3]);
		expect(outer.rotation.x).toBe(0);
		expect(outer.rotation.y).toBe(0);
		expect(outer.rotation.z).toBe(0);

		// inner immediately gets initial resting rotation
		expect(inner.rotation.x).toBeCloseTo(0.2, 5);
		expect(inner.rotation.y).toBeCloseTo(0.4, 5);
		expect(inner.rotation.z).toBeCloseTo(0.6, 5);

		const downEvent = createPointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1 });
		await fireEvent(inner, 'pointerdown', { nativeEvent: downEvent });

		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 200, clientY: 150, pointerId: 1 }));
		await advance(40, 0.016);

		expect(inner.rotation.x).toBeGreaterThan(0.2);
		expect(inner.rotation.y).toBeGreaterThan(0.4);
		expect(inner.rotation.z).toBeCloseTo(0.6, 5);

		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 200, clientY: 150, pointerId: 1 }));
		await advance(20, 0.016);
		expect(inner.rotation.z).toBeCloseTo(0.6, 5);
	});

	it('drags in local mode using store.snapshot.size fallback when canvas clientWidth is 0', async () => {
		const { canvas, inner, fireEvent, advance, starts, ends } = setup({
			polar: [-Math.PI, Math.PI],
			azimuth: [-Infinity, Infinity],
			speed: 1,
			damping: 0.01,
		});

		// jsdom canvas has 0 layout width/height so size fallback (1000 x 500) must be used
		expect(canvas.clientWidth).toBe(0);
		expect(canvas.clientHeight).toBe(0);

		const stopPropagation = vi.fn();
		const downEvent = createPointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 7 });
		await fireEvent(inner, 'pointerdown', { nativeEvent: downEvent, stopPropagation });

		expect(stopPropagation).toHaveBeenCalledTimes(1);
		expect(starts).toEqual([downEvent]);

		// non-matching pointerId is ignored
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 900, clientY: 400, pointerId: 99 }));

		// dx = 250 / 1000 * 2pi = pi/2; dy = 125 / 500 * pi = pi/4
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 350, clientY: 225, pointerId: 7 }));
		await advance(40, 0.016);

		expect(inner.rotation.y).toBeCloseTo(Math.PI / 2, 3);
		expect(inner.rotation.x).toBeCloseTo(Math.PI / 4, 3);

		// non-matching pointerup is ignored
		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 350, clientY: 225, pointerId: 99 }));
		expect(ends).toHaveLength(0);

		const upEvent = createPointerEvent('pointerup', { clientX: 350, clientY: 225, pointerId: 7 });
		window.dispatchEvent(upEvent);
		expect(ends).toEqual([upEvent]);
	});

	it('ignores secondary mouse buttons and non-primary pointers', async () => {
		const { inner, fireEvent, starts } = setup();

		const rightClick = createPointerEvent('pointerdown', { button: 2, pointerType: 'mouse', isPrimary: true });
		await fireEvent(inner, 'pointerdown', { nativeEvent: rightClick });

		const secondaryTouch = createPointerEvent('pointerdown', { button: 0, pointerType: 'touch', isPrimary: false });
		await fireEvent(inner, 'pointerdown', { nativeEvent: secondaryTouch });

		expect(starts).toHaveLength(0);
	});

	it('drags in global mode from target element pointerdown and ignores local pointerdown', async () => {
		const customEl = document.createElement('div');
		const { inner, fireEvent, advance, starts, ends } = setup({
			global: true,
			domElement: customEl,
			polar: [-Math.PI, Math.PI],
			damping: 0.01,
		});

		// local pointerdown should be ignored when global is true
		await fireEvent(inner, 'pointerdown', {
			nativeEvent: createPointerEvent('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 }),
		});
		expect(starts).toHaveLength(0);

		const downEvent = createPointerEvent('pointerdown', { clientX: 50, clientY: 50, pointerId: 3 });
		customEl.dispatchEvent(downEvent);
		expect(starts).toEqual([downEvent]);

		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 300, clientY: 175, pointerId: 3 }));
		await advance(40, 0.016);

		expect(inner.rotation.y).toBeCloseTo(Math.PI / 2, 3);
		expect(inner.rotation.x).toBeCloseTo(Math.PI / 4, 3);

		const cancelEvent = createPointerEvent('pointercancel', { clientX: 300, clientY: 175, pointerId: 3 });
		window.dispatchEvent(cancelEvent);
		expect(ends).toEqual([cancelEvent]);
	});

	it('clamps rotation to polar and azimuth bounds relative to resting rotation', async () => {
		const { canvas, inner, advance } = setup({
			global: true,
			rotation: [0.1, -0.2, 0.3],
			polar: [-0.3, 0.5],
			azimuth: [-0.4, 0.6],
			damping: 0.01,
		});

		canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 500, clientY: 250, pointerId: 1 }));
		// push far past positive limits
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 5000, clientY: 5000, pointerId: 1 }));
		await advance(40, 0.016);

		expect(inner.rotation.x).toBeCloseTo(0.1 + 0.5, 3);
		expect(inner.rotation.y).toBeCloseTo(-0.2 + 0.6, 3);
		expect(inner.rotation.z).toBeCloseTo(0.3, 5);

		// push far past negative limits
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: -5000, clientY: -5000, pointerId: 1 }));
		await advance(40, 0.016);

		expect(inner.rotation.x).toBeCloseTo(0.1 - 0.3, 3);
		expect(inner.rotation.y).toBeCloseTo(-0.2 - 0.4, 3);
		expect(inner.rotation.z).toBeCloseTo(0.3, 5);

		window.dispatchEvent(createPointerEvent('pointerup', { clientX: -5000, clientY: -5000, pointerId: 1 }));
	});

	it('snaps back to resting rotation on release with boolean snap and custom numeric snap duration', async () => {
		const slow = setup({
			global: true,
			rotation: [0.1, 0.2, 0.3],
			polar: [-Math.PI, Math.PI],
			snap: true,
			damping: 0.5,
		});

		slow.canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 }));
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 250, clientY: 125, pointerId: 1 }));
		await slow.advance(200, 0.016);
		expect(slow.inner.rotation.y).toBeCloseTo(0.2 + Math.PI / 2, 2);

		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 250, clientY: 125, pointerId: 1 }));
		await slow.advance(5, 0.016);
		const slowMidDistance = Math.abs(slow.inner.rotation.y - 0.2);

		await slow.advance(300, 0.016);
		expect(slow.inner.rotation.x).toBeCloseTo(0.1, 3);
		expect(slow.inner.rotation.y).toBeCloseTo(0.2, 3);
		expect(slow.inner.rotation.z).toBeCloseTo(0.3, 5);
		slow.destroy();

		TestBed.resetTestingModule();

		const fast = setup({
			global: true,
			rotation: [0.1, 0.2, 0.3],
			polar: [-Math.PI, Math.PI],
			snap: 0.05,
			damping: 0.5,
		});

		fast.canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 }));
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 250, clientY: 125, pointerId: 1 }));
		await fast.advance(200, 0.016);
		expect(fast.inner.rotation.y).toBeCloseTo(0.2 + Math.PI / 2, 2);

		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 250, clientY: 125, pointerId: 1 }));
		await fast.advance(5, 0.016);
		const fastMidDistance = Math.abs(fast.inner.rotation.y - 0.2);

		// numeric snap: 0.05 snaps significantly faster than damping: 0.5
		expect(fastMidDistance).toBeLessThan(slowMidDistance);

		await fast.advance(60, 0.016);
		expect(fast.inner.rotation.x).toBeCloseTo(0.1, 3);
		expect(fast.inner.rotation.y).toBeCloseTo(0.2, 3);
		expect(fast.inner.rotation.z).toBeCloseTo(0.3, 5);
	});

	it('scales inner group toward zoom while dragging and returns to 1 on release', async () => {
		const { canvas, inner, advance } = setup({
			global: true,
			zoom: 1.5,
			damping: 0.05,
		});

		expect(inner.scale.toArray()).toEqual([1, 1, 1]);

		canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1 }));
		await advance(40, 0.016);

		expect(inner.scale.x).toBeCloseTo(1.5, 3);
		expect(inner.scale.y).toBeCloseTo(1.5, 3);
		expect(inner.scale.z).toBeCloseTo(1.5, 3);

		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1 }));
		await advance(40, 0.016);

		expect(inner.scale.x).toBeCloseTo(1, 3);
		expect(inner.scale.y).toBeCloseTo(1, 3);
		expect(inner.scale.z).toBeCloseTo(1, 3);
	});

	it('invalidates demand-mode rendering while damping and stops invalidating once settled', async () => {
		const { store, canvas, advance } = setup({
			global: true,
			damping: 0.05,
		});

		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');

		// idle frames do not invalidate
		await advance(3, 0.016);
		expect(invalidateSpy).not.toHaveBeenCalled();

		canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 }));
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 200, clientY: 0, pointerId: 1 }));
		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 200, clientY: 0, pointerId: 1 }));

		invalidateSpy.mockClear();

		// damping frame invalidates while moving
		await advance(1, 0.016);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		// advance until settled
		await advance(120, 0.016);
		invalidateSpy.mockClear();

		// once settled, further frames must not invalidate
		await advance(5, 0.016);
		expect(invalidateSpy).not.toHaveBeenCalled();
	});

	it('manages grab and grabbing cursor without LIFO inversion when hovering in/out mid-drag', async () => {
		const { canvas, inner, fireEvent, flush } = setup({
			global: false,
			cursor: true,
		});

		expect(canvas.style.cursor).toBe('');

		await fireEvent(inner, 'pointerover');
		flush();
		expect(canvas.style.cursor).toBe('grab');

		await fireEvent(inner, 'pointerdown', {
			nativeEvent: createPointerEvent('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 }),
		});
		flush();
		expect(canvas.style.cursor).toBe('grabbing');

		// leaving and re-entering mid-drag must keep cursor as grabbing (never invert to grab)
		await fireEvent(inner, 'pointerout');
		flush();
		expect(canvas.style.cursor).toBe('grabbing');

		await fireEvent(inner, 'pointerover');
		flush();
		expect(canvas.style.cursor).toBe('grabbing');

		// releasing while still hovered returns to grab
		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 10, clientY: 10, pointerId: 1 }));
		flush();
		expect(canvas.style.cursor).toBe('grab');

		// leaving restores original cursor
		await fireEvent(inner, 'pointerout');
		flush();
		expect(canvas.style.cursor).toBe('');
	});

	it('respects cursor: false and global mode cursor transitions', () => {
		const { canvas, options, flush } = setup({
			global: true,
			cursor: true,
		});

		expect(canvas.style.cursor).toBe('grab');

		canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 }));
		flush();
		expect(canvas.style.cursor).toBe('grabbing');

		window.dispatchEvent(createPointerEvent('pointerup', { clientX: 10, clientY: 10, pointerId: 1 }));
		flush();
		expect(canvas.style.cursor).toBe('grab');

		options.set({ global: true, cursor: false });
		flush();
		expect(canvas.style.cursor).toBe('');
	});

	it('ref-counts touch-action: none across multiple instances sharing the same canvas', () => {
		const enabledA = signal(true);
		const enabledB = signal(true);

		@Component({
			template: `
				<ngts-presentation-controls [options]="{ enabled: enabledA() }">
					<ngt-mesh />
				</ngts-presentation-controls>
				<ngts-presentation-controls [options]="{ enabled: enabledB() }">
					<ngt-mesh />
				</ngts-presentation-controls>
			`,
			imports: [NgtsPresentationControls],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class DualScene {
			enabledA = enabledA;
			enabledB = enabledB;
		}

		const { canvas, fixture } = NgtTestBed.create(DualScene, {
			mockCanvasOptions: {
				beforeReturn: (el) => {
					el.style.touchAction = 'pan-y';
				},
			},
		});

		expect(canvas.style.touchAction).toBe('none');

		// disabling first instance keeps touch-action: none because second is still enabled
		enabledA.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(canvas.style.touchAction).toBe('none');

		// disabling second instance restores the exact original inline touch-action
		enabledB.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(canvas.style.touchAction).toBe('pan-y');

		// re-enabling re-acquires lease
		enabledA.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(canvas.style.touchAction).toBe('none');

		fixture.destroy();
		expect(canvas.style.touchAction).toBe('pan-y');
	});

	it('cleans up active drag, listeners, cursor, and touch-action on disable, target change, and destroy', async () => {
		const { canvas, inner, options, ends, advance, flush, destroy } = setup({
			global: true,
			zoom: 1.4,
			damping: 0.01,
		});

		expect(canvas.style.touchAction).toBe('none');
		expect(canvas.style.cursor).toBe('grab');

		// start dragging then disable mid-drag
		canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 }));
		flush();
		expect(canvas.style.cursor).toBe('grabbing');

		options.set({ global: true, enabled: false, zoom: 1.4, damping: 0.01 });
		flush();

		// disabling releases drag without emitting PointerEvent end, restores touch-action & cursor
		expect(ends).toHaveLength(0);
		expect(canvas.style.touchAction).toBe('');
		expect(canvas.style.cursor).toBe('');

		// subsequent window pointermove is ignored because listeners were removed
		window.dispatchEvent(createPointerEvent('pointermove', { clientX: 500, clientY: 200, pointerId: 1 }));
		await advance(40, 0.016);
		expect(inner.rotation.y).toBeCloseTo(0, 5);
		expect(inner.scale.x).toBeCloseTo(1, 3);

		// re-enable, start dragging on canvas, then retarget domElement mid-drag
		const nextTarget = document.createElement('div');
		options.set({ global: true, enabled: true, zoom: 1.4, damping: 0.01 });
		flush();
		canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 0, clientY: 0, pointerId: 2 }));
		flush();
		expect(canvas.style.cursor).toBe('grabbing');

		options.set({ global: true, enabled: true, domElement: nextTarget, zoom: 1.4, damping: 0.01 });
		flush();
		expect(canvas.style.touchAction).toBe('');
		expect(canvas.style.cursor).toBe('');
		expect(nextTarget.style.touchAction).toBe('none');
		expect(nextTarget.style.cursor).toBe('grab');
		expect(ends).toHaveLength(0);

		// start dragging on nextTarget then destroy mid-drag
		nextTarget.dispatchEvent(createPointerEvent('pointerdown', { clientX: 0, clientY: 0, pointerId: 3 }));
		flush();
		expect(nextTarget.style.cursor).toBe('grabbing');

		destroy();
		expect(nextTarget.style.touchAction).toBe('');
		expect(nextTarget.style.cursor).toBe('');
		expect(ends).toHaveLength(0);
	});

	it('syncs resting rotation when rotation option changes while idle', async () => {
		const { inner, options, advance, flush } = setup({
			rotation: [0, 0, 0],
			damping: 0.01,
		});

		options.set({ rotation: [0.3, -0.5, 0.25], damping: 0.01 });
		flush();
		await advance(40, 0.016);

		expect(inner.rotation.x).toBeCloseTo(0.3, 3);
		expect(inner.rotation.y).toBeCloseTo(-0.5, 3);
		expect(inner.rotation.z).toBeCloseTo(0.25, 3);
	});

	it('ends drag cleanly on lostpointercapture', () => {
		const { canvas, starts, ends } = setup({ global: true });

		canvas.dispatchEvent(createPointerEvent('pointerdown', { clientX: 10, clientY: 10, pointerId: 5 }));
		expect(starts).toHaveLength(1);

		const lostEvent = createPointerEvent('lostpointercapture', { pointerId: 5 });
		canvas.dispatchEvent(lostEvent);
		expect(ends).toEqual([lostEvent]);
	});

	it('ends drag cleanly when lostpointercapture is dispatched on document for a disconnected target', async () => {
		const customEl = document.createElement('div');
		document.body.appendChild(customEl);

		const { inner, starts, ends, advance, flush } = setup({
			global: true,
			domElement: customEl,
			damping: 0.01,
		});

		try {
			customEl.dispatchEvent(createPointerEvent('pointerdown', { clientX: 10, clientY: 10, pointerId: 8 }));
			flush();
			expect(starts).toHaveLength(1);
			expect(customEl.style.cursor).toBe('grabbing');

			// disconnect the captured target so browsers deliver lostpointercapture to document
			customEl.remove();

			const lostEvent = createPointerEvent('lostpointercapture', { pointerId: 8 });
			document.dispatchEvent(lostEvent);
			flush();

			expect(ends).toEqual([lostEvent]);
			expect(customEl.style.cursor).toBe('grab');

			// subsequent pointermove must be ignored because drag listeners were cleaned up
			window.dispatchEvent(createPointerEvent('pointermove', { clientX: 500, clientY: 200, pointerId: 8 }));
			await advance(40, 0.016);
			expect(inner.rotation.y).toBeCloseTo(0, 5);
		} finally {
			customEl.remove();
		}
	});
});
