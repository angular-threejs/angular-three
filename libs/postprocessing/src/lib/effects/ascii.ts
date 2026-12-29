import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
} from '@angular/core';
import { NgtArgs, pick } from 'angular-three';
import { BlendFunction, Effect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffect } from '../effect';
import { areOptionsEqual } from '../pass-utils';

/**
 * Fragment shader for the ASCII effect.
 * Converts the scene into ASCII character representation based on pixel brightness.
 */
const fragment = /* language=glsl glsl */ `
uniform sampler2D uCharacters;
uniform float uCharactersCount;
uniform float uCellSize;
uniform bool uInvert;
uniform vec3 uColor;

const vec2 SIZE = vec2(16.);

vec3 greyscale(vec3 color, float strength) {
    float g = dot(color, vec3(0.299, 0.587, 0.114));
    return mix(color, vec3(g), strength);
}

vec3 greyscale(vec3 color) {
    return greyscale(color, 1.0);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec2 cell = resolution / uCellSize;
    vec2 grid = 1.0 / cell;
    vec2 pixelizedUV = grid * (0.5 + floor(uv / grid));
    vec4 pixelized = texture2D(inputBuffer, pixelizedUV);
    float greyscaled = greyscale(pixelized.rgb).r;

    if (uInvert) {
        greyscaled = 1.0 - greyscaled;
    }

    float characterIndex = floor((uCharactersCount - 1.0) * greyscaled);
    vec2 characterPosition = vec2(mod(characterIndex, SIZE.x), floor(characterIndex / SIZE.y));
    vec2 offset = vec2(characterPosition.x, -characterPosition.y) / SIZE;
    vec2 charUV = mod(uv * (cell / SIZE), 1.0 / SIZE) - vec2(0., 1.0 / SIZE) + offset;
    vec4 asciiCharacter = texture2D(uCharacters, charUV);

    asciiCharacter.rgb = uColor * asciiCharacter.r;
    asciiCharacter.a = pixelized.a;
    outputColor = asciiCharacter;
}
`;

/**
 * Configuration options for the ASCII effect.
 */
export interface ASCIIEffectOptions {
	/** Font family to use for rendering characters. @default 'arial' */
	font?: string;
	/** Character set ordered from darkest to brightest. @default " .:,'-^=*+?!|0#X%WM@" */
	characters?: string;
	/** Font size in pixels for the character texture. @default 54 */
	fontSize?: number;
	/** Size of each cell in pixels. @default 16 */
	cellSize?: number;
	/** Color of the ASCII characters. @default '#ffffff' */
	color?: THREE.ColorRepresentation;
	/** Whether to invert the brightness mapping. @default false */
	invert?: boolean;
	/** Blend function for combining with the scene. @default BlendFunction.NORMAL */
	blendFunction?: BlendFunction;
	/** Opacity of the effect. @default 1 */
	opacity?: number;
}

function createAsciiCharactersTexture(characters: string, font: string, fontSize: number): THREE.CanvasTexture {
	const canvas = document.createElement('canvas');
	const SIZE = 1024;
	const MAX_PER_ROW = 16;
	const CELL = SIZE / MAX_PER_ROW;

	canvas.width = canvas.height = SIZE;
	const texture = new THREE.CanvasTexture(
		canvas,
		undefined,
		THREE.RepeatWrapping,
		THREE.RepeatWrapping,
		THREE.NearestFilter,
		THREE.NearestFilter,
	);
	const context = canvas.getContext('2d');

	if (!context) {
		throw new Error('Context not available');
	}

	context.clearRect(0, 0, SIZE, SIZE);
	context.font = `${fontSize}px ${font}`;
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.fillStyle = '#fff';

	for (let i = 0; i < characters.length; i++) {
		const char = characters[i];
		const x = i % MAX_PER_ROW;
		const y = Math.floor(i / MAX_PER_ROW);
		context.fillText(char, x * CELL + CELL / 2, y * CELL + CELL / 2);
	}

	texture.needsUpdate = true;
	return texture;
}

/**
 * Postprocessing effect that renders the scene as ASCII art.
 *
 * @example
 * ```typescript
 * const effect = new ASCIIEffect({
 *     cellSize: 12,
 *     color: '#00ff00',
 *     characters: ' .:-=+*#%@',
 * });
 * ```
 */
export class ASCIIEffect extends Effect {
	private _characters: string;
	private _font: string;
	private _fontSize: number;

	constructor({
		font = 'arial',
		characters = ` .:,'-^=*+?!|0#X%WM@`,
		fontSize = 54,
		cellSize = 16,
		color = '#ffffff',
		invert = false,
		blendFunction,
		opacity,
	}: ASCIIEffectOptions = {}) {
		const charactersTexture = createAsciiCharactersTexture(characters, font, fontSize);
		const uniforms = new Map<string, THREE.Uniform>([
			['uCharacters', new THREE.Uniform(charactersTexture)],
			['uCellSize', new THREE.Uniform(cellSize)],
			['uCharactersCount', new THREE.Uniform(characters.length)],
			['uColor', new THREE.Uniform(new THREE.Color(color))],
			['uInvert', new THREE.Uniform(invert)],
		]);

		super('ASCIIEffect', fragment, { blendFunction, uniforms });

		this._characters = characters;
		this._font = font;
		this._fontSize = fontSize;

		if (opacity !== undefined) {
			this.blendMode.opacity.value = opacity;
		}
	}

	private getUniform<T>(name: string, fallback: T): T {
		return (this.uniforms.get(name)?.value as T | undefined) ?? fallback;
	}

	private setUniform(name: string, value: unknown): void {
		const uniform = this.uniforms.get(name);
		if (uniform) uniform.value = value;
	}

	private updateCharactersTexture(): void {
		const uniform = this.uniforms.get('uCharacters');
		if (!uniform) return;
		const previous = uniform.value as THREE.Texture | null | undefined;
		uniform.value = this.createCharactersTexture(this._characters, this._font, this._fontSize);
		previous?.dispose();
	}

	/** Size of each cell in pixels. */
	get cellSize(): number {
		return this.getUniform('uCellSize', 16);
	}

	set cellSize(value: number) {
		this.setUniform('uCellSize', value);
	}

	/** Whether brightness mapping is inverted. */
	get invert(): boolean {
		return this.getUniform('uInvert', false);
	}

	set invert(value: boolean) {
		this.setUniform('uInvert', value);
	}

	/** Color of the ASCII characters. */
	get color(): THREE.Color {
		return this.getUniform('uColor', new THREE.Color('#ffffff'));
	}

	set color(value: THREE.ColorRepresentation) {
		const uniform = this.uniforms.get('uColor');
		if (uniform?.value instanceof THREE.Color) {
			uniform.value.set(value);
		}
	}

	/** Character set ordered from darkest to brightest. */
	get characters(): string {
		return this._characters;
	}

	set characters(value: string) {
		if (value === this._characters) return;
		this._characters = value;
		this.setUniform('uCharactersCount', value.length);
		this.updateCharactersTexture();
	}

	/** Font family used for rendering characters. */
	get font(): string {
		return this._font;
	}

	set font(value: string) {
		if (value === this._font) return;
		this._font = value;
		this.updateCharactersTexture();
	}

	/** Font size in pixels for the character texture. */
	get fontSize(): number {
		return this._fontSize;
	}

	set fontSize(value: number) {
		if (value === this._fontSize) return;
		this._fontSize = value;
		this.updateCharactersTexture();
	}

	/**
	 * Creates a texture containing all the ASCII characters.
	 *
	 * @param characters - Character set to render
	 * @param font - Font family to use
	 * @param fontSize - Font size in pixels
	 */
	public createCharactersTexture(characters: string, font: string, fontSize: number): THREE.Texture {
		return createAsciiCharactersTexture(characters, font, fontSize);
	}

	override dispose(): void {
		const uniform = this.uniforms.get('uCharacters');
		if (uniform?.value instanceof THREE.Texture) {
			uniform.value.dispose();
			uniform.value = null;
		}
		super.dispose();
	}
}

/**
 * Applies an ASCII art postprocessing effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-ascii [options]="{ cellSize: 12, color: '#00ff00' }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-ascii',
	template: `
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpASCII {
	options = input({} as ASCIIEffectOptions);

	private hostEffect = inject(NgtpEffect, { host: true });
	private ctorOptions = pick(this.options, ['font', 'characters', 'fontSize'], areOptionsEqual);

	effect = computed(() => new ASCIIEffect(this.ctorOptions()));

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		if (opts.cellSize !== undefined) params['cellSize'] = opts.cellSize;
		if (opts.color !== undefined) params['color'] = opts.color;
		if (opts.invert !== undefined) params['invert'] = opts.invert;

		const blendFunction = this.hostEffect.blendFunction() ?? opts.blendFunction;
		if (blendFunction !== undefined) params['blendMode.blendFunction'] = blendFunction;

		const opacity = this.hostEffect.opacity() ?? opts.opacity;
		if (opacity !== undefined) params['blendMode.opacity.value'] = opacity;

		return params;
	});

	constructor() {
		effect((onCleanup) => {
			const eff = this.effect();
			onCleanup(() => eff.dispose());
		});
	}
}
