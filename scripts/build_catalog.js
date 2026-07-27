import fs from 'fs';
import path from 'path';

const BASE_NIZIMA_DIR = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\nizima';
const INDEX_DIR = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\live2d-nizima-index';

const COLLECTIONS = [
    { name: 'Initial Batch', path: path.join(BASE_NIZIMA_DIR, 'initial_collection') },
    { name: 'Richard Collection', path: path.join(BASE_NIZIMA_DIR, 'richard_collection') },
    { name: 'Kyo Collection', path: path.join(BASE_NIZIMA_DIR, 'kyo_collection') },
    { name: 'Shinobu Collection', path: path.join(BASE_NIZIMA_DIR, 'shinobu_collection') },
    { name: 'Nana Collection', path: path.join(BASE_NIZIMA_DIR, 'nana_collection') }
];

async function main() {
    console.log('🚀 Checking catalog index status...');
    let totalZips = 0;

    for (const col of COLLECTIONS) {
        if (!fs.existsSync(col.path)) continue;
        const zips = fs.readdirSync(col.path).filter(f => f.endsWith('.zip'));
        totalZips += zips.length;
        console.log(`  - ${col.name}: ${zips.length} archives`);
    }

    console.log(`✅ Total Archival Zip Packages across all collections: ${totalZips}`);
}

main();
