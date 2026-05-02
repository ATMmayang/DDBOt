import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginSass } from '@rsbuild/plugin-sass';

const path = require('path');

export default defineConfig({
    plugins: [
        pluginSass({
            sassLoaderOptions: {
                sourceMap: true,
                sassOptions: {
                    // includePaths: [path.resolve(__dirname, 'src')],
                },
                // additionalData: `@use "${path.resolve(__dirname, 'src/components/shared/styles')}" as *;`,
            },
            exclude: /node_modules/,
        }),
        pluginReact(),
    ],
    source: {
        entry: {
            index: './src/main.tsx',
        },
        define: {
            'process.env': {
                TRANSLATIONS_CDN_URL: JSON.stringify(process.env.TRANSLATIONS_CDN_URL),
                R2_PROJECT_NAME: JSON.stringify(process.env.R2_PROJECT_NAME),
                CROWDIN_BRANCH_NAME: JSON.stringify(process.env.CROWDIN_BRANCH_NAME),
                TRACKJS_TOKEN: JSON.stringify(process.env.TRACKJS_TOKEN),
                APP_ENV: JSON.stringify(process.env.APP_ENV),
                REF_NAME: JSON.stringify(process.env.REF_NAME),
                REMOTE_CONFIG_URL: JSON.stringify(process.env.REMOTE_CONFIG_URL),
                GD_CLIENT_ID: JSON.stringify(process.env.GD_CLIENT_ID),
                GD_APP_ID: JSON.stringify(process.env.GD_APP_ID),
                GD_API_KEY: JSON.stringify(process.env.GD_API_KEY),
                DATADOG_SESSION_REPLAY_SAMPLE_RATE: JSON.stringify(process.env.DATADOG_SESSION_REPLAY_SAMPLE_RATE),
                DATADOG_SESSION_SAMPLE_RATE: JSON.stringify(process.env.DATADOG_SESSION_SAMPLE_RATE),
                DATADOG_APPLICATION_ID: JSON.stringify(process.env.DATADOG_APPLICATION_ID),
                DATADOG_CLIENT_TOKEN: JSON.stringify(process.env.DATADOG_CLIENT_TOKEN),
                RUDDERSTACK_KEY: JSON.stringify(process.env.RUDDERSTACK_KEY),
                GROWTHBOOK_CLIENT_KEY: JSON.stringify(process.env.GROWTHBOOK_CLIENT_KEY),
                GROWTHBOOK_DECRYPTION_KEY: JSON.stringify(process.env.GROWTHBOOK_DECRYPTION_KEY),
            },
        },
        alias: {
            react: path.resolve('./node_modules/react'),
            'react-dom': path.resolve('./node_modules/react-dom'),
            '@/external': path.resolve(__dirname, './src/external'),
            '@/components': path.resolve(__dirname, './src/components'),
            '@/hooks': path.resolve(__dirname, './src/hooks'),
            '@/utils': path.resolve(__dirname, './src/utils'),
            '@/constants': path.resolve(__dirname, './src/constants'),
            '@/stores': path.resolve(__dirname, './src/stores'),
            ...(() => {
                const fs = require('fs');
                const topLevel = path.resolve(__dirname, 'node_modules/@deriv/quill-icons');
                const nested   = path.resolve(__dirname, 'node_modules/@deriv-com/quill-ui/node_modules/@deriv/quill-icons');
                let base = nested;
                try {
                    const pkg = JSON.parse(fs.readFileSync(path.join(topLevel, 'package.json'), 'utf8'));
                    if (pkg.exports && pkg.exports['./Illustration']) base = topLevel;
                } catch {}
                const esm = path.join(base, 'dist', 'esm');
                return {
                    '@deriv/quill-icons':              path.join(esm, 'index.js'),
                    '@deriv/quill-icons/Legacy':       path.join(esm, 'react', 'Legacy', 'index.js'),
                    '@deriv/quill-icons/LabelPaired':  path.join(esm, 'react', 'LabelPaired', 'index.js'),
                    '@deriv/quill-icons/Currencies':   path.join(esm, 'react', 'Currencies', 'index.js'),
                    '@deriv/quill-icons/Illustration': path.join(esm, 'react', 'Illustration', 'index.js'),
                    '@deriv/quill-icons/Flags':        path.join(esm, 'react', 'Flags', 'index.js'),
                    '@deriv/quill-icons/Illustrative': path.join(esm, 'react', 'Illustrative', 'index.js'),
                    '@deriv/quill-icons/Logo':         path.join(esm, 'react', 'Logo', 'index.js'),
                    '@deriv/quill-icons/Markets':      path.join(esm, 'react', 'Markets', 'index.js'),
                    '@deriv/quill-icons/PaymentMethods': path.join(esm, 'react', 'PaymentMethods', 'index.js'),
                    '@deriv/quill-icons/Accounts':     path.join(esm, 'react', 'Accounts', 'index.js'),
                    '@deriv/quill-icons/Social':       path.join(esm, 'react', 'Social', 'index.js'),
                    '@deriv/quill-icons/Standalone':   path.join(esm, 'react', 'Standalone', 'index.js'),
                    '@deriv/quill-icons/TradeTypes':   path.join(esm, 'react', 'TradeTypes', 'index.js'),
                };
            })(),
        },
    },
    output: {
        copy: [
            {
                from: 'node_modules/@deriv/deriv-charts/dist/*',
                to: 'js/smartcharts/[name][ext]',
                globOptions: {
                    ignore: ['**/*.LICENSE.txt'],
                },
            },
            { from: 'node_modules/@deriv/deriv-charts/dist/chart/assets/*', to: 'assets/[name][ext]' },
            { from: 'node_modules/@deriv/deriv-charts/dist/chart/assets/fonts/*', to: 'assets/fonts/[name][ext]' },
            { from: 'node_modules/@deriv/deriv-charts/dist/chart/assets/shaders/*', to: 'assets/shaders/[name][ext]' },
            { from: path.join(__dirname, 'public') },
        ],
        // Ensure service worker is not cached by the browser
        filename: {
            js: ({ chunk }) => {
                // Don't add hash to service worker
                if (chunk?.name === 'sw') {
                    return '[name].js';
                }
                return '[name].[contenthash:8].js';
            },
        },
    },
    html: {
        template: './index.html',
    },
    server: {
        port: 5000,
        host: '0.0.0.0',
        compress: true,
        headers: {
            'Cross-Origin-Opener-Policy': 'unsafe-none',
            'Cross-Origin-Embedder-Policy': 'unsafe-none',
            'Cache-Control': 'no-cache',
        },
    },
    dev: {
        hmr: true,
    },
    tools: {
        rspack: {
            plugins: [],
            resolve: {},
            module: {
                rules: [
                    {
                        test: /\.xml$/,
                        exclude: /node_modules/,
                        use: 'raw-loader',
                    },
                ],
            },
        },
    },
});
