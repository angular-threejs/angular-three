import '@analogjs/vitest-angular/setup-zone';
// vitest-webgl-canvas-mock is incompatible with Vitest 4.0 (cannot reassign global.window)
// Import the mock setup directly instead
import mockWindow from 'vitest-webgl-canvas-mock/src/window.js';
mockWindow(window);

import { getTestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';

// jsdom@27 does not implement Blob.prototype.arrayBuffer or Blob.prototype.text
if (typeof Blob !== 'undefined') {
	if (typeof Blob.prototype.arrayBuffer !== 'function') {
		Blob.prototype.arrayBuffer = function arrayBuffer(): Promise<ArrayBuffer> {
			return new Promise<ArrayBuffer>((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(reader.result as ArrayBuffer);
				reader.onerror = () => reject(reader.error);
				reader.readAsArrayBuffer(this);
			});
		};
	}

	if (typeof Blob.prototype.text !== 'function') {
		Blob.prototype.text = function text(): Promise<string> {
			return new Promise<string>((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(reader.result as string);
				reader.onerror = () => reject(reader.error);
				reader.readAsText(this);
			});
		};
	}
}

getTestBed().initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
