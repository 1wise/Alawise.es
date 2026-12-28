import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAppRoute } from '../src/utils/routing.ts';
import { getSeoMetadata } from '../src/utils/seo.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');
const releaseDir = path.join(rootDir, 'release');

const BASE_COMMIT_REF = '8972887a1c6079c162f7ff38701f2a9c03768432';
const ALAWISE_HOSTNAMES = new Set(['alawise.es', 'www.alawise.es']);

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const manifest = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'src/data/booksManifest.json'), 'utf8')
);


function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Generate crawlable head content independently of client-side JS.
function renderSeoHtml(html, meta) {
  const replaceable = new Set(['description','robots','author','og:title','og:description','og:type','og:url','og:site_name','og:image','twitter:card','twitter:title','twitter:description','twitter:image']);
  const base = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<meta\b[^>]*>/gi, tag => {
      const m = tag.match(/(?:name|property)=["']([^"']+)["']/i);
      return m && replaceable.has(m[1]) ? '' : tag;
    })
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, '');
  const tags = [
    ['name','description',meta.description], ['name','robots',meta.robots], ['name','author',meta.author],
    ['property','og:title',meta.title], ['property','og:description',meta.description], ['property','og:type',meta.type],
    ['property','og:url',meta.canonical], ['property','og:site_name','AlaWise'], ['property','og:image','https://www.alawise.es/favicon-192.png'],
    ['name','twitter:card','summary'], ['name','twitter:title',meta.title], ['name','twitter:description',meta.description],
    ['name','twitter:image','https://www.alawise.es/favicon-192.png'],
  ].filter(([, , value]) => value).map(([key, name, value]) => `    <meta ${key}="${name}" content="${escapeHtml(value)}" />`);
  if (meta.canonical) tags.push(`    <link rel="canonical" href="${escapeHtml(meta.canonical)}" />`);
  if (meta.structuredData) tags.push(`    <script id="alawise-structured-data" type="application/ld+json">${JSON.stringify(meta.structuredData).replace(/</g, '\\u003c')}</script>`);
  return base.replace('</head>', tags.join('\n')+'\n  </head>');
}

function normalizeRoute(raw) {
  return raw.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
}

function collectAuthorizedRoutes(booksManifest) {
  const routes = new Set([
    '1-s',
    'manifiesto',
    'so',
    'rag',
    'openminds-rag',
    'fuentes',
    'verificador',
  ]);

  for (const item of booksManifest) {
    if (item.sourceUrl) {
      try {
        const parsed = new URL(item.sourceUrl);
        if (ALAWISE_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
          const clean = normalizeRoute(parsed.pathname);
          if (clean) routes.add(clean);
        }
      } catch {
        // Skip invalid URLs
      }
    }
    if (item.parentSlug) {
      routes.add(normalizeRoute(`${item.parentSlug}/${item.slug}`));
    }
    if (item.slug !== '1-s') {
      routes.add(item.slug);
      routes.add(`libro/${item.slug}`);
    }
  }

  return Array.from(routes).sort();
}

function escapeRegex(route) {
  return route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateHtaccess(authorizedRoutes) {
  const lines = [
    '# ==========================================================================',
    `# AlaWise.es — Edición estática beta (${pkg.version}) para OVH compartido`,
    '# SOLO PARA EL SUBDOMINIO/CARPETA INDEPENDIENTE DE LA BETA ESTÁTICA.',
    '# No mezclar con reglas de WordPress ni sobrescribir la raíz actual.',
    '# ==========================================================================',
    '',
    'Options -Indexes',
    'DirectoryIndex index.html',
    'ErrorDocument 404 /404.html',
    '',
    '<IfModule mod_rewrite.c>',
    '  RewriteEngine On',
    '  RewriteBase /',
    '',
    '  # Nunca interceptar archivos o directorios existentes (assets, books/*.json, etc.)',
    '  RewriteCond %{REQUEST_FILENAME} -f [OR]',
    '  RewriteCond %{REQUEST_FILENAME} -d',
    '  RewriteRule ^ - [L]',
    '',
    '  # Nunca redirigir a HTML recursos estáticos ausentes (devolver 404 real)',
    '  RewriteRule \\.(?:js|mjs|css|json|jpg|jpeg|png|webp|gif|svg|ico|woff2?|ttf|map|txt|xml)$ - [R=404,L]',
    '',
    '  # Fallback SPA restringido estrictamente a rutas autorizadas del catálogo',
    ...authorizedRoutes.map((route) => `  RewriteRule ^${escapeRegex(route)}/?$ /index.html [L]`),
    '</IfModule>',
    '',
    '<IfModule mod_headers.c>',
    '  # Evitar indexación en buscadores mientras sea beta privada',
    '  Header set X-Robots-Tag "noindex, nofollow"',
    '  <FilesMatch "\\.(js|css|jpg|jpeg|png|webp|svg|woff2?)$">',
    '    Header set Cache-Control "public, max-age=2592000"',
    '  </FilesMatch>',
    '  <FilesMatch "\\.(html|json)$">',
    '    Header set Cache-Control "public, max-age=300, must-revalidate"',
    '  </FilesMatch>',
    '</IfModule>',
    '',
  ];
  return lines.join('\n');
}

function walkFilesSorted(baseDir, relPrefix = '') {
  const entries = fs.readdirSync(path.join(baseDir, relPrefix), { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const files = [];
  for (const entry of entries) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...walkFilesSorted(baseDir, rel));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

// 1. Validate dist/ exists
const distIndexPath = path.join(distDir, 'index.html');
if (!fs.existsSync(distIndexPath)) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}
const indexHtml = fs.readFileSync(distIndexPath, 'utf8');

// 2. Compute authoritative route allow-list & write public/.htaccess + dist/.htaccess
const authorizedRoutes = collectAuthorizedRoutes(manifest);
const htaccessContent = generateHtaccess(authorizedRoutes);
fs.writeFileSync(path.join(publicDir, '.htaccess'), htaccessContent, 'utf8');
fs.writeFileSync(path.join(distDir, '.htaccess'), htaccessContent, 'utf8');

// 3. Write dist/404.html and pre-render static fallback index.html for every authorized route
//    (ensures direct URLs return HTTP 200 even on static hosts without mod_rewrite!)
const canonicals = new Set();
function pageHtml(pathname) {
  const meta = getSeoMetadata(parseAppRoute(pathname, manifest), manifest);
  if (meta.canonical && !meta.robots.startsWith('noindex')) canonicals.add(meta.canonical);
  return renderSeoHtml(indexHtml, meta);
}
fs.writeFileSync(distIndexPath, pageHtml('/'), 'utf8');
fs.writeFileSync(path.join(distDir, '404.html'), pageHtml('/404'), 'utf8');
for (const route of authorizedRoutes) {
  const routeDir = path.join(distDir, ...route.split('/'));
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, 'index.html'), pageHtml('/'+route+'/'), 'utf8');
}
fs.writeFileSync(path.join(distDir,'robots.txt'),
  'User-agent: *\nDisallow: /api/\nDisallow: /editor/\nSitemap: https://www.alawise.es/sitemap.xml\n', 'utf8');
const sitemap = ['<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...Array.from(canonicals).sort().map(url => `  <url><loc>${escapeHtml(url)}</loc></url>`), '</urlset>',''].join('\n');
fs.writeFileSync(path.join(distDir,'sitemap.xml'), sitemap, 'utf8');

// 4. Audit dist/ for forbidden dev/secret artifacts
const allDistFiles = walkFilesSorted(distDir);
const forbidden = allDistFiles.filter(
  (rel) =>
    rel.startsWith('node_modules/') ||
    rel.startsWith('.git/') ||
    rel === '.env' ||
    rel.endsWith('.env') ||
    rel.startsWith('integracion/')
);
if (forbidden.length > 0) {
  console.error('Forbidden files found in dist/:', forbidden);
  process.exit(1);
}

// 5. Generate SHA-256 manifest of dist/
fs.mkdirSync(releaseDir, { recursive: true });
const fileEntries = allDistFiles.map((rel) => {
  const abs = path.join(distDir, rel);
  const stat = fs.statSync(abs);
  return {
    path: rel,
    bytes: stat.size,
    sha256: sha256File(abs),
  };
});

const totalBytes = fileEntries.reduce((acc, f) => acc + f.bytes, 0);
const npmVersion = execFileSync('npm', ['-v'], { encoding: 'utf8' }).trim();
const zipName = `alawise-static-ovh-v${pkg.version}.zip`;
const zipPath = path.join(releaseDir, zipName);

// 6. Build deterministic reproducible ZIP (sorted entries + fixed DOS timestamp + hidden .htaccess)
const pyScript = `
import os, sys, zipfile
dist_dir = sys.argv[1]
zip_path = sys.argv[2]
files = sys.argv[3:]
FIXED_DT = (2026, 12, 27, 12, 0, 0)
with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for rel in files:
        abs_path = os.path.join(dist_dir, rel)
        zi = zipfile.ZipInfo(filename=rel, date_time=FIXED_DT)
        zi.compress_type = zipfile.ZIP_DEFLATED
        zi.external_attr = 0o644 << 16
        with open(abs_path, 'rb') as f:
            zf.writestr(zi, f.read())
`;

execFileSync('python3', ['-c', pyScript, distDir, zipPath, ...allDistFiles], {
  stdio: 'inherit',
});

const zipSha256 = sha256File(zipPath);
const zipBytes = fs.statSync(zipPath).size;

const manifestObj = {
  schema: 'alawise-static-ovh-release-manifest-v1',
  packageName: pkg.name,
  version: pkg.version,
  baseCommitRef: BASE_COMMIT_REF,
  toolchain: {
    node: process.version,
    npm: npmVersion,
    vite: pkg.dependencies.vite,
  },
  zipArtifact: {
    filename: zipName,
    bytes: zipBytes,
    sha256: zipSha256,
  },
  distSummary: {
    fileCount: fileEntries.length,
    totalBytes,
    authorizedRoutesCount: authorizedRoutes.length,
    includesHtaccess: allDistFiles.includes('.htaccess'),
    includes404Html: allDistFiles.includes('404.html'),
  },
  authorizedRoutes,
  files: fileEntries,
};

fs.writeFileSync(
  path.join(releaseDir, 'dist-manifest-sha256.json'),
  JSON.stringify(manifestObj, null, 2) + '\n',
  'utf8'
);

fs.writeFileSync(
  path.join(releaseDir, `${zipName}.sha256`),
  `${zipSha256}  ${zipName}\n`,
  'utf8'
);

fs.writeFileSync(
  path.join(releaseDir, 'SHA256SUMS.txt'),
  fileEntries.map((f) => `${f.sha256}  ${f.path}`).join('\n') + '\n',
  'utf8'
);

console.log(
  JSON.stringify(
    {
      version: pkg.version,
      baseCommitRef: BASE_COMMIT_REF,
      zipPath: `release/${zipName}`,
      zipBytes,
      zipSha256,
      distFiles: fileEntries.length,
      authorizedRoutes: authorizedRoutes.length,
    },
    null,
    2
  )
);
