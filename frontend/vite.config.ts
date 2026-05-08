import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import viteCompression from 'vite-plugin-compression';

export default defineConfig({
	plugins: [
		react(),
		// Gzip compression
		viteCompression({
			algorithm: 'gzip',
			ext: '.gz',
			threshold: 1024, // Compress files larger than 1KB
			deleteOriginFile: false,
			compressionOptions: {
				level: 9, // Maximum compression
			},
		}),
	],
	base: process.env.BASE_PATH ?? '/dataapps/acc8e00a-12d4-4681-bf8b-49139efab551',
	server: {
		port: 8080,
		proxy: {
			'/api': {
				target: 'https://app.rapidcanvas.ai',
				secure: false,
				changeOrigin: true,
			},
		},
	},
	build: {
		// Enable source maps for better debugging (optional, can disable for production)
		sourcemap: false,
		// Increase chunk size warning limit
		chunkSizeWarningLimit: 1000,
		rollupOptions: {
			output: {
				// Manual chunk splitting strategy for better code splitting
				manualChunks: (id) => {
					// Vendor chunks - separate large libraries
					if (id.includes('node_modules')) {
						// React and React DOM
						if (id.includes('react') || id.includes('react-dom') || id.includes('scheduler')) {
							return 'react-vendor';
						}
						// Material UI
						if (id.includes('@mui')) {
							return 'mui-vendor';
						}
						// Syncfusion (large library)
						if (id.includes('@syncfusion')) {
							return 'syncfusion-vendor';
						}
						// Drag and drop
						if (id.includes('@hello-pangea/dnd')) {
							return 'dnd-vendor';
						}
						// React Query
						if (id.includes('@tanstack/react-query')) {
							return 'react-query-vendor';
						}
						// Plotly (large visualization library)
						if (id.includes('plotly') || id.includes('react-plotly')) {
							return 'plotly-vendor';
						}
						// RapidCanvas packages
						if (id.includes('@rapidcanvas')) {
							return 'rapidcanvas-vendor';
						}
						// Axios and other HTTP clients
						if (id.includes('axios')) {
							return 'http-vendor';
						}
						// Date libraries
						if (id.includes('moment') || id.includes('dayjs')) {
							return 'date-vendor';
						}
						// Other utilities
						if (id.includes('lodash') || id.includes('papaparse') || id.includes('xlsx')) {
							return 'utils-vendor';
						}
						// Lottie animations
						if (id.includes('lottie')) {
							return 'lottie-vendor';
						}
						// React Router
						if (id.includes('react-router')) {
							return 'router-vendor';
						}
						// Lucide icons
						if (id.includes('lucide-react')) {
							return 'icons-vendor';
						}
						// React Window
						if (id.includes('react-window')) {
							return 'react-window-vendor';
						}
						// All other node_modules
						return 'vendor';
					}
					// App source — kept in one chunk to avoid circular
					// dependencies between pages, hooks, components, etc.
					if (
						id.includes('/pages/') ||
						id.includes('/hooks/') ||
						id.includes('/components/') ||
						id.includes('/store/') ||
						id.includes('/utils/')
					) {
						return 'app';
					}
				},
				// Chunk file naming
				chunkFileNames: (chunkInfo) => {
					const facadeModuleId = chunkInfo.facadeModuleId
						? chunkInfo.facadeModuleId
								.split('/')
								.pop()
								?.replace(/\.[^.]*$/, '')
						: 'chunk';
					return `js/${facadeModuleId}-[hash].js`;
				},
				entryFileNames: 'js/[name]-[hash].js',
				assetFileNames: (assetInfo) => {
					const info = assetInfo.name.split('.');
					const ext = info[info.length - 1];
					if (/png|jpe?g|svg|gif|tiff|bmp|ico/i.test(ext)) {
						return `images/[name]-[hash][extname]`;
					}
					if (/woff2?|eot|ttf|otf/i.test(ext)) {
						return `fonts/[name]-[hash][extname]`;
					}
					return `assets/[name]-[hash][extname]`;
				},
			},
		},
		// Optimize dependencies
		commonjsOptions: {
			include: [/node_modules/],
		},
		// Minification - using esbuild (faster, built into Vite, default)
		minify: 'esbuild',
	},
});
