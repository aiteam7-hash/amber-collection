import { defineConfig } from 'vite';
import wgsl from '@vgpu/wgsl/loader-vite';

export default defineConfig({ plugins: [wgsl({ minify: true })] });
