import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	Signal,
	untracked,
	viewChild,
} from '@angular/core';
import {
	beforeRender,
	extend,
	getInstanceState,
	injectStore,
	is,
	NgtArgs,
	NgtParent,
	NgtThreeElements,
	omit,
	pick,
	prepare,
	resolveRef,
} from 'angular-three';
import { Trail, type TrailProps } from 'angular-three-soba/vanilla-exports';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';

type OmitTarget<T> = T extends unknown ? Omit<T, 'target'> : never;

/**
 * Configuration options for the NgtsTrail component.
 * Combines Three.js group element options with trail-specific properties,
 * preserving the custom `{ geometry, material }` discriminated union.
 */
export type NgtsTrailOptions = Partial<Omit<NgtThreeElements['ngt-group'], 'attach' | 'dispose' | 'children'>> &
	OmitTarget<TrailProps>;

const defaultAttenuation = (width: number) => width;

/**
 * Default options for the trail effect.
 * @default { width: 0.2, length: 1, decay: 1, local: false, stride: 0, interval: 1, instanceCount: 10 }
 */
const defaultTrailOptions: NgtsTrailOptions = {
	width: 0.2,
	length: 1,
	decay: 1,
	local: false,
	stride: 0,
	interval: 1,
	instanceCount: 10,
	attenuation: defaultAttenuation,
};

function normalizeLength(length: number | undefined): { disabled: boolean; safeLength: number } {
	const rawLength = length ?? 1;
	const disabled = !Number.isFinite(rawLength) || rawLength <= 0;
	const safeLength = disabled ? 0.2 : Math.max(0.2, Math.round(rawLength * 10) / 10);
	return { disabled, safeLength };
}

/**
 * Renders a ribbon or instanced trail following a moving 3D target object.
 *
 * The followed object can be provided explicitly via `[target]` (either a `THREE.Object3D`
 * or an `ElementRef<THREE.Object3D>`), or implicitly by projecting a child object inside
 * `<ngts-trail>`. When `local` is `false` (default), the trail is mounted directly on the
 * scene to prevent double-transforms under offset ancestors; when `local` is `true`, it is
 * mounted on the target's parent.
 *
 * Passing both `geometry` and `material` switches the trail to `THREE.InstancedMesh` mode.
 * User-supplied `geometry` and `material` are never disposed by this component.
 *
 * @example
 * ```html
 * <!-- Implicit projected target -->
 * <ngts-trail [options]="{ width: 1, length: 4, color: '#f8d628' }">
 *   <ngt-mesh>
 *     <ngt-sphere-geometry *args="[0.25, 16, 16]" />
 *     <ngt-mesh-basic-material color="#f8d628" />
 *   </ngt-mesh>
 * </ngts-trail>
 *
 * <!-- Explicit target reference -->
 * <ngt-mesh #targetMesh>
 *   <ngt-box-geometry />
 *   <ngt-mesh-standard-material />
 * </ngt-mesh>
 * <ngts-trail [target]="targetMesh" [options]="{ width: 0.5, length: 6, decay: 1 }" />
 * ```
 */
@Component({
	selector: 'ngts-trail',
	template: `
		<ngt-group #anchor [parameters]="parameters()">
			<ng-content />
		</ngt-group>
		@if (trail(); as trail) {
			@if (trailParity()) {
				<ng-container *parent="trailParent()">
					<ngt-primitive *args="[trail]" />
				</ng-container>
			} @else {
				<ng-container *parent="trailParent()">
					<ngt-primitive *args="[trail]" />
				</ng-container>
			}
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	imports: [NgtArgs, NgtParent],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsTrail {
	/**
	 * Explicit object for the trail to follow.
	 * When omitted, the first projected child object inside `<ngts-trail>` is used.
	 */
	target = input<ElementRef<THREE.Object3D | undefined> | THREE.Object3D | null | undefined>();

	/** Configuration options for the trail effect and anchor group. */
	options = input<NgtsTrailOptions, '' | NgtsTrailOptions>(defaultTrailOptions, {
		transform: mergeInputs(defaultTrailOptions) as (value: '' | NgtsTrailOptions) => NgtsTrailOptions,
	});

	protected parameters = omit(this.options, [
		'width',
		'length',
		'decay',
		'local',
		'stride',
		'interval',
		'instanceCount',
		'color',
		'attenuation',
		'geometry',
		'material',
	]);

	/** Reference to the anchor group hosting projected children. */
	anchorRef = viewChild<ElementRef<THREE.Group>>('anchor');

	private store = injectStore();

	private geometry = pick(this.options, 'geometry');
	private material = pick(this.options, 'material');
	private local = pick(this.options, 'local');
	private trailVisualOptions = pick(this.options, [
		'width',
		'length',
		'decay',
		'local',
		'stride',
		'interval',
		'instanceCount',
		'color',
		'attenuation',
	]);

	private currentTrail: Trail | null = null;
	private disposedTrails = new WeakSet<Trail>();
	private ownedTrails = new WeakSet<THREE.Object3D>();
	private isLengthDisabled = false;
	private trailGeneration = 0;
	private tmpOrigin = new THREE.Vector3();

	/**
	 * The resolved `THREE.Object3D` followed by the trail, either from `[target]`
	 * or the first projected child of `#anchor`.
	 */
	resolvedTarget: Signal<THREE.Object3D | undefined> = computed(() => {
		const explicit = resolveRef(this.target() ?? undefined);
		if (explicit) return explicit;
		const anchor = this.anchorRef()?.nativeElement;
		if (!anchor) return undefined;
		const objects = getInstanceState(anchor)?.objects() as THREE.Object3D[] | undefined;
		return objects?.find((obj) => !this.ownedTrails.has(obj));
	});

	protected trailParent = computed(() => {
		const target = this.resolvedTarget();
		if (this.local() && target) {
			const ngtParent = getInstanceState(target)?.parent();
			const parent = target.parent ?? (is.three<THREE.Object3D>(ngtParent, 'isObject3D') ? ngtParent : null);
			if (parent) {
				if (!is.instance(parent)) prepare(parent, 'ngt-primitive', { store: this.store });
				return parent;
			}
		}
		return this.store.scene();
	});

	/**
	 * The underlying `Trail` instance, or `null` while no target is resolved.
	 * Recreated only when the resolved target, custom geometry, or custom material changes.
	 */
	readonly trail: Signal<Trail | null> = computed(() => {
		const target = this.resolvedTarget();
		const geometry = this.geometry();
		const material = this.material();

		if (this.currentTrail) {
			this.disposeTrail(this.currentTrail);
			this.currentTrail = null;
		}

		if (!target) {
			this.isLengthDisabled = false;
			return null;
		}

		const { width, length, decay, local, stride, interval, instanceCount, color, attenuation } = untracked(
			this.trailVisualOptions,
		);
		const { disabled, safeLength } = normalizeLength(length);
		const isLocal = local ?? false;
		const isCustom = !!(geometry && material);

		const baseProps = {
			target,
			width: width ?? 0.2,
			length: safeLength,
			decay: decay ?? 1,
			local: isLocal,
			stride: stride ?? 0,
			interval: Math.max(1, interval ?? 1),
			instanceCount: instanceCount ?? 10,
			color: isCustom
				? color !== undefined
					? new THREE.Color(color)
					: undefined
				: new THREE.Color(color ?? '#ffffff'),
			attenuation: attenuation ?? defaultAttenuation,
		};

		let instance: Trail;
		if (geometry && material && color === undefined) {
			const dummyMaterial = new THREE.MeshBasicMaterial();
			instance = new Trail({ ...baseProps, geometry, material: dummyMaterial });
			instance.trailData.material = material;
			(instance.trailData.mesh as THREE.InstancedMesh).material = material;
			dummyMaterial.dispose();
			instance.trailParams.color = undefined as unknown as THREE.ColorRepresentation;
		} else {
			instance = geometry && material ? new Trail({ ...baseProps, geometry, material }) : new Trail(baseProps);
		}

		this.ownedTrails.add(instance);

		this.isLengthDisabled = disabled;
		instance.visible = !disabled;

		if (isLocal) {
			this.resetTrailHistory(instance, target, true);
		}

		this.currentTrail = instance;
		this.trailGeneration++;
		return instance;
	});

	protected trailParity = computed(() => {
		this.trail();
		return this.trailGeneration % 2 === 0;
	});

	constructor() {
		extend({ Group });

		effect(() => {
			const trail = this.trail();
			const target = this.resolvedTarget();
			const { width, length, decay, local, stride, interval, instanceCount, color, attenuation } =
				this.trailVisualOptions();
			if (!trail || !target) return;

			const { disabled, safeLength } = normalizeLength(length);
			const isLocal = local ?? false;
			const prevLocal = trail.trailParams.local;
			const prevPointsLength = trail.trailData.points.length;

			if (trail.trailData.isUsingCustomGeometry && color === undefined) {
				(trail.trailParams as { color?: THREE.ColorRepresentation }).color = undefined;
			}

			trail.rebuildTrail({
				target,
				width: width ?? 0.2,
				length: safeLength,
				decay: decay ?? 1,
				local: isLocal,
				stride: stride ?? 0,
				interval: Math.max(1, interval ?? 1),
				instanceCount: instanceCount ?? 10,
				color: trail.trailData.isUsingCustomGeometry
					? color !== undefined
						? new THREE.Color(color)
						: undefined
					: new THREE.Color(color ?? '#ffffff'),
				attenuation: attenuation ?? defaultAttenuation,
			});

			if (trail.trailData.isUsingCustomGeometry && trail.trailData.mesh instanceof THREE.InstancedMesh) {
				trail.trailData.mesh.frustumCulled = false;
				trail.trailData.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
			}

			this.isLengthDisabled = disabled;
			trail.visible = !disabled;

			const localChanged = prevLocal !== isLocal;
			const lengthChanged = trail.trailData.points.length !== prevPointsLength;
			if (localChanged || (isLocal && lengthChanged)) {
				this.resetTrailHistory(trail, target, isLocal);
			}
		});

		effect(() => {
			const trail = this.trail();
			const width = this.store.size.width();
			const height = this.store.size.height();
			if (!trail || width <= 0 || height <= 0) return;
			if (!trail.trailData.isUsingCustomGeometry) {
				trail.updateSize(width, height);
				return;
			}
			const material = trail.trailData.material as { uniforms?: { resolution?: { value?: unknown } } };
			if (material?.uniforms?.resolution?.value instanceof THREE.Vector2) {
				trail.updateSize(width, height);
			}
		});

		inject(DestroyRef).onDestroy(() => {
			if (this.currentTrail) {
				this.disposeTrail(this.currentTrail);
				this.currentTrail = null;
			}
		});

		beforeRender(() => {
			if (this.isLengthDisabled) return;
			this.trail()?.update();
		});
	}

	private resetTrailHistory(trail: Trail, target: THREE.Object3D, local: boolean) {
		let origin: THREE.Vector3;
		if (local) {
			origin = target.position;
		} else {
			target.updateWorldMatrix(true, false);
			origin = target.getWorldPosition(this.tmpOrigin);
		}

		const points = trail.trailData.points;
		for (let i = 0; i + 2 < points.length; i += 3) {
			points[i] = origin.x;
			points[i + 1] = origin.y;
			points[i + 2] = origin.z;
		}

		const trailTemp = (trail as unknown as { trailTemp?: { prevPosition?: THREE.Vector3 } }).trailTemp;
		trailTemp?.prevPosition?.copy(origin);

		if (trail.trailData.isUsingCustomGeometry) {
			const updateInstances = (trail as unknown as { updateInstances?: () => void }).updateInstances;
			if (typeof updateInstances === 'function') {
				updateInstances.call(trail);
			}
		} else {
			const geometry = trail.trailData.geometry as {
				setPoints?: (pts: Float32Array, att?: (w: number) => number) => void;
			};
			if (typeof geometry.setPoints === 'function') {
				geometry.setPoints(points, trail.trailParams.attenuation);
			}
		}
	}

	private disposeTrail(trail: Trail) {
		if (this.disposedTrails.has(trail)) return;
		this.disposedTrails.add(trail);

		if (!trail.trailData.isUsingCustomGeometry) {
			trail.trailData.geometry.dispose();
			(trail.trailData.material as THREE.Material).dispose();
		}

		if (trail.trailData.mesh instanceof THREE.InstancedMesh) {
			trail.trailData.mesh.dispose();
		}
	}
}
